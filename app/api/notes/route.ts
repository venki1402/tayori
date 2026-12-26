import { errorResponse } from "@/lib/api-errors";
import { MAX_UPLOAD_BYTES } from "@/lib/audio/ffmpeg";
import { DEMO_GROUP_ID, DEMO_LANGS } from "@/lib/demo";
import { requirePasscode } from "@/lib/guard";
import { istDate } from "@/lib/pipeline/dates";
import { processNote } from "@/lib/pipeline/note";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

const MAX_NOTES_PER_MEMBER_PER_DAY = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A member sends a voice note. Runs the whole note pipeline before replying. */
export async function POST(request: Request) {
  const denied = requirePasscode(request);
  if (denied) return denied;

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 4096) {
    return Response.json({ error: "Recording is too large" }, { status: 413 });
  }
  const form = await request.formData();
  const file = form.get("audio");
  const userId = form.get("userId");
  if (!(file instanceof Blob) || file.size === 0) {
    return Response.json({ error: "No audio received" }, { status: 400 });
  }
  const language = DEMO_LANGS.find((l) => l === form.get("language"));
  if (!language) {
    return Response.json({ error: "Pick the language you will speak" }, { status: 400 });
  }
  if (typeof userId !== "string" || !UUID.test(userId)) {
    return Response.json({ error: "Pick who you are" }, { status: 400 });
  }

  try {
    const sent = await supabaseAdmin()
      .from("notes")
      .select("id", { count: "exact", head: true })
      .eq("group_id", DEMO_GROUP_ID)
      .eq("user_id", userId)
      .eq("show_date", istDate());
    if ((sent.count ?? 0) >= MAX_NOTES_PER_MEMBER_PER_DAY) {
      return Response.json(
        { error: "That is 10 notes today. More tomorrow." },
        { status: 429 },
      );
    }
    const result = await processNote({
      groupId: DEMO_GROUP_ID,
      userId,
      language,
      audio: new Uint8Array(await file.arrayBuffer()),
    });
    return Response.json({ transcript: result.transcript, clipSec: result.clipSec });
  } catch (err) {
    return errorResponse(err);
  }
}
