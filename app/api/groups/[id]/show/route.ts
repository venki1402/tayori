import { errorResponse } from "@/lib/api-errors";
import { MAX_BUILDS_PER_SHOW } from "@/lib/limits";
import { membership, requireUser } from "@/lib/server/auth";
import { latestShowFor } from "@/lib/server/show";
import { supabaseAdmin } from "@/lib/supabase/admin";

const LINK_SECONDS = 3600;

/**
 * The latest ready show, in my listening language, with short-lived links
 * to each audio file. Falls back to another language if mine was not made
 * (for example, I joined after the show was built).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/groups/[id]/show">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    const mine = await membership(session, id);
    if (!mine) return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });

    const show = await latestShowFor(session, id);
    if (show.state === "none") return Response.json({ show: null });
    if (show.state === "locked") return Response.json({ show: { date: show.date, locked: true } });

    // Storage has no policies, so links are made with the server's key,
    // and only for files named in a manifest this member may read.
    const paths = [...new Set(show.manifest.segments.map((s) => s.audio))];
    const signed = await supabaseAdmin().storage.from("audio").createSignedUrls(paths, LINK_SECONDS);
    if (signed.error) throw new Error(`signing failed: ${signed.error.message}`);
    const urlByPath = new Map(signed.data.map((s) => [s.path, s.signedUrl]));

    return Response.json({
      show: {
        date: show.date,
        locked: false,
        streak: show.streak,
        summary: show.summary,
        lang: show.language,
        inMyLanguage: show.inMyLanguage,
        rebuildsLeft: mine.role === "owner" ? Math.max(0, MAX_BUILDS_PER_SHOW - show.buildCount) : 0,
        segments: show.manifest.segments.map((s) =>
          s.type === "host"
            ? { type: "host", text: s.text, url: urlByPath.get(s.audio) }
            : {
                type: "clip",
                noteId: s.note_id,
                speaker: s.speaker,
                seconds: s.end,
                headline: s.headline === true,
                url: urlByPath.get(s.audio),
              },
        ),
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
