import { errorResponse } from "@/lib/api-errors";
import { MAX_BUILDS_PER_SHOW } from "@/lib/limits";
import { membership, requireUser } from "@/lib/server/auth";
import { isShowDate } from "@/lib/pipeline/engagement";
import { showFor } from "@/lib/server/show";
import { supabaseAdmin } from "@/lib/supabase/admin";

const LINK_SECONDS = 3600;

/**
 * A ready show in my listening language, with short-lived links to each
 * audio file: the latest one, or with ?date=YYYY-MM-DD an earlier one.
 * Falls back to another language if mine was not made (for example, I
 * joined after the show was built).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/groups/[id]/show">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    const mine = await membership(session, id);
    if (!mine) return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });

    const date = new URL(request.url).searchParams.get("date") ?? undefined;
    if (date !== undefined && !isShowDate(date)) {
      return Response.json({ error: "That is not a date", code: "show_not_found" }, { status: 400 });
    }
    const show = await showFor(session, id, date);
    if (show.state === "none") return Response.json({ show: null });
    // One answer for every reason a date has no show for this member.
    if (show.state === "missing") {
      return Response.json({ error: "There is no show for that day", code: "show_not_found" }, { status: 404 });
    }
    // Only the latest show can be locked.
    if (show.state === "locked") return Response.json({ show: { date: show.date, locked: true, latest: true } });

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
        latest: show.latest,
        streak: show.streak,
        summary: show.summary,
        lang: show.language,
        inMyLanguage: show.inMyLanguage,
        // Only the latest show can be remade.
        rebuildsLeft: mine.role === "owner" && show.latest ? Math.max(0, MAX_BUILDS_PER_SHOW - show.buildCount) : 0,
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
