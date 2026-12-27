import { errorResponse } from "@/lib/api-errors";
import { MAX_UPLOAD_BYTES } from "@/lib/audio/ffmpeg";
import { isLang } from "@/lib/languages";
import { DEMO_NOTES_PER_SHOW, MAX_NOTES_PER_MEMBER_PER_SHOW } from "@/lib/limits";
import { processNote } from "@/lib/pipeline/note";
import { isUuid, membership, requireUser } from "@/lib/server/auth";
import { openShowDate } from "@/lib/pipeline/dates";
import { closedShowDates, currentOpenShow } from "@/lib/server/group";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

/** A member sends a voice note. Runs the whole note pipeline before replying. */
export async function POST(request: Request, ctx: RouteContext<"/api/groups/[id]/notes">) {
  const started = Date.now();
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    if (!(await membership(session, id))) {
      return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });
    }
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_UPLOAD_BYTES + 4096) {
      return Response.json({ error: "Recording is too large", code: "too_large" }, { status: 413 });
    }
    const form = await request.formData();
    const file = form.get("audio");
    if (!(file instanceof Blob) || file.size === 0) {
      return Response.json({ error: "No audio received", code: "no_audio" }, { status: 400 });
    }

    // A call-in: the clip being answered must be one this member can see,
    // in this group. Read as the member, so row-level security decides.
    const replyTo = form.get("replyTo");
    let replyToNoteId: string | null = null;
    if (typeof replyTo === "string" && replyTo) {
      const original = isUuid(replyTo)
        ? await session.db.from("notes").select("id").eq("id", replyTo).eq("group_id", id).maybeSingle()
        : { data: null };
      if (!original.data) return Response.json({ error: "That clip cannot be replied to", code: "bad_reply" }, { status: 400 });
      replyToNoteId = replyTo;
    }

    const db = supabaseAdmin();
    const [group, profile] = await Promise.all([
      db.from("groups").select("id, type, cutoff_time, time_zone, demo_source").eq("id", id).single(),
      db.from("profiles").select("speak_lang").eq("id", session.userId).single(),
    ]);
    if (group.error || profile.error) throw new Error("group or profile read failed");
    const language = profile.data.speak_lang;
    if (!isLang(language)) return Response.json({ error: "Set your language first", code: "need_profile" }, { status: 409 });

    const schedule = group.data as { id: string; cutoff_time: string; time_zone: string; demo_source: string | null };
    const showDate = await currentOpenShow(schedule);
    const sent = await db
      .from("notes")
      .select("id", { count: "exact", head: true })
      .eq("group_id", id)
      .eq("user_id", session.userId)
      .eq("show_date", showDate);
    // A demo copy needs no code to make, so it gets fewer notes.
    if (group.data.demo_source && (sent.count ?? 0) >= DEMO_NOTES_PER_SHOW) {
      return Response.json(
        { error: `The demo takes ${DEMO_NOTES_PER_SHOW} notes for each show.`, code: "demo_notes_limit" },
        { status: 429 },
      );
    }
    if ((sent.count ?? 0) >= MAX_NOTES_PER_MEMBER_PER_SHOW) {
      return Response.json({ error: "That is 10 notes for this show. More next time.", code: "notes_limit" }, { status: 429 });
    }

    const checksMs = Date.now() - started;
    const result = await processNote({
      groupId: id,
      userId: session.userId,
      showDate,
      language,
      replyToNoteId,
      team: group.data.type === "team",
      // If that show was closed in the meantime, the note moves to the next.
      currentShowDate: async () => {
        const closed = await closedShowDates(id, showDate);
        return closed.includes(showDate) ? openShowDate(schedule, closed) : showDate;
      },
      audio: new Uint8Array(await file.arrayBuffer()),
    });
    return Response.json({
      transcript: result.transcript,
      clipSec: result.clipSec,
      showDate: result.showDate,
      aired: result.aired,
      // Durations only. Shown nowhere; there to diagnose a slow send.
      timings: { checks: checksMs, ...result.timings, total: Date.now() - started },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
