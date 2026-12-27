import { errorResponse } from "@/lib/api-errors";
import { membership, requireUser } from "@/lib/server/auth";
import { isShowDate } from "@/lib/pipeline/engagement";
import { showFor, showMp3Path } from "@/lib/server/show";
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
    const path = await showMp3Path(show);
    const storage = supabaseAdmin().storage.from("audio");
    const signed = await storage.createSignedUrl(path, 600, { download: `tayori-${show.date}.mp3` });
    if (signed.error) throw new Error(`signing failed: ${signed.error.message}`);
    return Response.json({ url: signed.data.signedUrl });
  } catch (err) {
    return errorResponse(err);
  }
}
