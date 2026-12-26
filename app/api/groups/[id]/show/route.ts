import { errorResponse } from "@/lib/api-errors";
import { MAX_BUILDS_PER_SHOW } from "@/lib/limits";
import type { Manifest } from "@/lib/pipeline/episode";
import { membership, requireUser } from "@/lib/server/auth";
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
    if (!mine) return Response.json({ error: "Group not found" }, { status: 404 });

    // Read as the member: row-level security guards episodes and variants.
    const [episode, profile] = await Promise.all([
      session.db
        .from("episodes")
        .select("id, show_date, build_count, episode_variants(language, manifest)")
        .eq("group_id", id)
        .eq("status", "ready")
        // Most recently built, not highest date: the two differ when a
        // group's cut-off time has just been changed.
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      session.db.from("profiles").select("listen_lang").eq("id", session.userId).single(),
    ]);
    if (!episode.data) return Response.json({ show: null });

    const variants = episode.data.episode_variants as unknown as { language: string; manifest: Manifest }[];
    const wanted = profile.data?.listen_lang as string | undefined;
    const variant = variants.find((v) => v.language === wanted) ?? variants[0];
    if (!variant) return Response.json({ show: null });

    // Storage has no policies, so links are made with the server's key,
    // and only for files named in a manifest this member may read.
    const paths = [...new Set(variant.manifest.segments.map((s) => s.audio))];
    const signed = await supabaseAdmin().storage.from("audio").createSignedUrls(paths, LINK_SECONDS);
    if (signed.error) throw new Error(`signing failed: ${signed.error.message}`);
    const urlByPath = new Map(signed.data.map((s) => [s.path, s.signedUrl]));

    return Response.json({
      show: {
        date: episode.data.show_date,
        lang: variant.language,
        inMyLanguage: variant.language === wanted,
        rebuildsLeft:
          mine.role === "owner"
            ? Math.max(0, MAX_BUILDS_PER_SHOW - Number(episode.data.build_count))
            : 0,
        segments: variant.manifest.segments.map((s) =>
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
