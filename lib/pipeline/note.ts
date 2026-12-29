import { randomUUID } from "node:crypto";
import { AudioError, meanVolumeDb, toMp3 } from "@/lib/audio/ffmpeg";
import { isLang, type Lang } from "@/lib/languages";
import { chat, transcribe, type Word } from "@/lib/sarvam";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { pickSpan } from "./clip";
import { NEUTRAL, judgeNote, type Judgement } from "./judge";

const SILENCE_DB = -60;
/** Mean volume below which a whole note is treated as holding no speech. Quiet speech measures about -35. */
const QUIET_DB = -48;

const GIST_SCHEMA = {
  name: "note_gist",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["gist_en", "first_word", "last_word"],
    properties: {
      gist_en: { type: "string", description: "One English sentence, at most 25 words." },
      first_word: { type: "integer", description: "Index of the first word of the clip." },
      last_word: { type: "integer", description: "Index of the last word of the clip." },
    },
  },
};

const GIST_SYSTEM = `You prepare voice notes for a family radio show.
You get one transcript as a numbered word list with start and end times in seconds.
Return JSON with:
- gist_en: one plain English sentence saying what was shared, written without a subject, for example "Went bowling with friends and scored 118." No names you were not given.
- first_word and last_word: the indexes of the most interesting continuous stretch to play on air, 5 to 10 seconds long. Start at the first word of a sentence and end at the last word of a sentence, so the clip is a complete thought.`;

type Gist = { gist_en: string; first_word: number; last_word: number };

function wordList(words: Word[]): string {
  return words
    .map((w, i) => `${i} [${w.start ?? "?"}-${w.end ?? "?"}] ${w.text}`)
    .join("\n");
}

export type NoteResult = {
  noteId: string;
  /** The show the note will air in, which can be later than the one asked for. */
  showDate: string;
  transcript: string;
  clipSec: number;
  aired: boolean;
  /** Milliseconds per step, to see where a slow upload spends its time. */
  timings: Record<string, number>;
};

/**
 * Everything that happens when a member sends a note:
 * convert -> [store + note row | transcript] -> gist and clip span ->
 * [Prism | cut and store the clip] -> note row updated.
 * Steps in brackets run at the same time, because the member is waiting.
 * Each paid step runs once; the note row records how far it got.
 * The caller has already checked that the sender belongs to the group.
 */
export async function processNote(input: {
  groupId: string;
  userId: string;
  /** The show this note will air in. */
  showDate: string;
  /** The member's speak-in language. */
  language: Lang;
  /** Team groups are judged with stand-up categories. */
  team?: boolean;
  /** Set when this note is a voice reply to an earlier clip. */
  replyToNoteId?: string | null;
  /**
   * Asked again just before the note is saved as usable. The show it was
   * meant for may have closed while it was being transcribed; a note left
   * on a closed show would never air.
   */
  currentShowDate?: () => Promise<string>;
  audio: Uint8Array;
}): Promise<NoteResult> {
  const db = supabaseAdmin();
  const storage = db.storage.from("audio");
  const timings: Record<string, number> = {};
  const timed = async <T>(step: string, work: () => Promise<T>): Promise<T> => {
    const start = Date.now();
    try {
      return await work();
    } finally {
      timings[step] = Date.now() - start;
    }
  };

  const { mp3, durationSec } = await timed("convert", () => toMp3(input.audio));
  // A recording with no sound in it is turned away before anything is paid for.
  if ((await timed("listen", () => meanVolumeDb(new Uint8Array(mp3)))) < QUIET_DB) {
    throw new AudioError("the recording is quiet: no speech");
  }
  const noteId = randomUUID();
  const audioPath = `notes/${noteId}.mp3`;

  // Saving the recording and transcribing it do not depend on each other.
  const [saved, heard] = await Promise.allSettled([
    timed("store", async () => {
      const upload = await storage.upload(audioPath, mp3, { contentType: "audio/mpeg" });
      if (upload.error) throw new Error(`note upload failed: ${upload.error.message}`);
      const inserted = await db.from("notes").insert({
        id: noteId,
        group_id: input.groupId,
        user_id: input.userId,
        show_date: input.showDate,
        audio_path: audioPath,
        duration_sec: durationSec,
        reply_to_note_id: input.replyToNoteId ?? null,
        status: "uploaded",
      });
      if (inserted.error) throw new Error(`note insert failed: ${inserted.error.message}`);
    }),
    timed("transcribe", () =>
      transcribe(
        new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }),
        { language: input.language, durationSec },
        { ref: `note:${noteId}:stt` },
      ),
    ),
  ]);
  if (saved.status === "rejected") throw saved.reason;

  try {
    if (heard.status === "rejected") throw heard.reason;
    const transcript = heard.value;
    if (!transcript.text.trim()) throw new AudioError("no speech in the transcript");

    const gist = await timed("gist", () =>
      chat<Gist>(
        {
          system: GIST_SYSTEM,
          user: `Audio length: ${durationSec.toFixed(1)} s\n\n${wordList(transcript.words)}`,
          schema: GIST_SCHEMA,
          maxTokens: 300,
          temperature: 0.2,
          mock: () => ({
            gist_en: "They made dosa on their own for the first time today.",
            first_word: 0,
            last_word: Math.max(0, transcript.words.length - 1),
          }),
        },
        { ref: `note:${noteId}:gist` },
      ),
    );

    const span = pickSpan(transcript.words, gist.first_word, gist.last_word, durationSec);
    const clipPath = `clips/${noteId}.mp3`;

    // Judging the note and cutting its clip both need only the gist.
    const [judgement] = await Promise.all([
      // Prism: may it air, what kind of note is it, how newsworthy. A note is
      // never lost because this step failed; it airs with a middle rank.
      timed("prism", () =>
        judgeNote(
          { gistEn: gist.gist_en, transcript: transcript.text, team: input.team },
          `note:${noteId}:prism`,
        ).catch(
          (err: unknown): Judgement => {
            console.error(`prism failed: ${err instanceof Error ? err.message : "unknown"}`);
            return NEUTRAL;
          },
        ),
      ),
      timed("clip", async () => {
        const clip = await toMp3(new Uint8Array(mp3), span);
        // A clip chosen from spoken words cannot be silent. If it is, the cut
        // is wrong, and a failed note is better than dead air in the show.
        if ((await meanVolumeDb(new Uint8Array(clip.mp3))) < SILENCE_DB) {
          throw new AudioError("the clip came out silent");
        }
        const upload = await storage.upload(clipPath, clip.mp3, { contentType: "audio/mpeg" });
        if (upload.error) throw new Error(`clip upload failed: ${upload.error.message}`);
      }),
    ]);

    let showDate = input.showDate;
    await timed("save", async () => {
      if (input.currentShowDate) showDate = await input.currentShowDate();
      const updated = await db
        .from("notes")
        .update({
          show_date: showDate,
          language: isLang(transcript.language) ? transcript.language : input.language,
          transcript: transcript.text,
          words: transcript.words,
          gist_en: gist.gist_en.slice(0, 300),
          safe_to_air: judgement.safeToAir,
          category: judgement.category,
          score: judgement.score,
          clip_path: clipPath,
          clip_start: span.start,
          clip_end: span.end,
          status: "transcribed",
        })
        .eq("id", noteId);
      if (updated.error) throw new Error(`note update failed: ${updated.error.message}`);
    });

    return {
      noteId,
      showDate,
      transcript: transcript.text,
      clipSec: span.end - span.start,
      aired: judgement.safeToAir,
      timings,
    };
  } catch (err) {
    await db.from("notes").update({ status: "failed" }).eq("id", noteId);
    throw err;
  }
}
