import { errorResponse } from "@/lib/api-errors";
import { concatMp3 } from "@/lib/audio/ffmpeg";
import { membership, requireUser } from "@/lib/server/auth";
import { isShowDate } from "@/lib/pipeline/engagement";
import { showFor } from "@/lib/server/show";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 120;

/**
 * A show as one MP3 file, for sharing outside the app: the latest one, or
 * with ?date=YYYY-MM-DD an earlier one. Joined with ffmpeg the first time
 * anyone asks, then reused. Costs no Sarvam credits.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/groups/[id]/show/mp3">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    if (!(await membership(session, id))) {
      return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });
    }
    const date = new URL(request.url).searchParams.get("date") ?? undefined;
    if (date !== undefined && !isShowDate(date)) {
      return Response.json({ error: "That is not a date", code: "show_not_found" }, { status: 400 });
    }
    const show = await showFor(session, id, date);
    if (show.state === "missing") {
      return Response.json({ error: "There is no show for that day", code: "show_not_found" }, { status: 404 });
    }
    if (show.state !== "open") {
      return Response.json({ error: "There is no show to download yet", code: "no_show" }, { status: 409 });
    }
    const admin = supabaseAdmin();
    const storage = admin.storage.from("audio");
    let path = show.mp3Path;
    if (!path) {
      const parts: Uint8Array[] = [];
      for (const segment of show.manifest.segments) {
        const file = await storage.download(segment.audio);
        if (file.error) throw new Error(`segment download failed: ${file.error.message}`);
        parts.push(new Uint8Array(await file.data.arrayBuffer()));
      }
      const mp3 = await concatMp3(parts);
      // The build count is in the name, so a remade show gets a new file.
      path = `renders/${show.episodeId}-${show.language}-${show.buildCount}.mp3`;
      const upload = await storage.upload(path, mp3, { contentType: "audio/mpeg", upsert: true });
      if (upload.error) throw new Error(`render upload failed: ${upload.error.message}`);
      await admin
        .from("episode_variants")
        .update({ mp3_path: path })
        .eq("episode_id", show.episodeId)
        .eq("language", show.language);
    }
    const signed = await storage.createSignedUrl(path, 600, { download: `tayori-${show.date}.mp3` });
    if (signed.error) throw new Error(`signing failed: ${signed.error.message}`);
    return Response.json({ url: signed.data.signedUrl });
  } catch (err) {
    return errorResponse(err);
  }
}
