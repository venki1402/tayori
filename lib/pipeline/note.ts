import { randomUUID } from "node:crypto";
import { AudioError, meanVolumeDb, toMp3 } from "@/lib/audio/ffmpeg";
import { isLang, type Lang } from "@/lib/languages";
import { chat, transcribe, type Word } from "@/lib/sarvam";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { pickSpan } from "./clip";
import { istDate } from "./dates";

const SILENCE_DB = -60;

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

export class NotFoundError extends Error {}

/**
 * Everything that happens when a member sends a note:
 * convert -> store -> note row -> transcript -> gist and clip span -> clip file.
 * Each paid step runs once; the note row records how far it got.
 */
export async function processNote(input: {
  groupId: string;
  userId: string;
  /** The language the member says they are speaking in. */
  language: Lang;
  audio: Uint8Array;
}): Promise<{ noteId: string; transcript: string; clipSec: number }> {
  const db = supabaseAdmin();
  const storage = db.storage.from("audio");

  const member = await db
    .from("memberships")
    .select("user_id")
    .eq("group_id", input.groupId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (member.error) throw new Error(`membership read failed: ${member.error.message}`);
  if (!member.data) throw new NotFoundError("not a member of this group");

  const { mp3, durationSec } = await toMp3(input.audio);

  const noteId = randomUUID();
  const audioPath = `notes/${noteId}.mp3`;
  const upload = await storage.upload(audioPath, mp3, { contentType: "audio/mpeg" });
  if (upload.error) throw new Error(`note upload failed: ${upload.error.message}`);

  const inserted = await db.from("notes").insert({
    id: noteId,
    group_id: input.groupId,
    user_id: input.userId,
    show_date: istDate(),
    audio_path: audioPath,
    duration_sec: durationSec,
    status: "uploaded",
  });
  if (inserted.error) throw new Error(`note insert failed: ${inserted.error.message}`);

  try {
    const transcript = await transcribe(
      new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }),
      { language: input.language, durationSec },
      { ref: `note:${noteId}:stt` },
    );
    if (!transcript.text.trim()) throw new Error("empty transcript");

    const gist = await chat<Gist>(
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
    );

    const span = pickSpan(transcript.words, gist.first_word, gist.last_word, durationSec);
    const clip = await toMp3(new Uint8Array(mp3), span);
    // A clip chosen from spoken words cannot be silent. If it is, the cut is
    // wrong, and a failed note is better than dead air in the show.
    if ((await meanVolumeDb(new Uint8Array(clip.mp3))) < SILENCE_DB) {
      throw new AudioError("the clip came out silent");
    }
    const clipPath = `clips/${noteId}.mp3`;
    const clipUpload = await storage.upload(clipPath, clip.mp3, { contentType: "audio/mpeg" });
    if (clipUpload.error) throw new Error(`clip upload failed: ${clipUpload.error.message}`);

    const updated = await db
      .from("notes")
      .update({
        language: isLang(transcript.language) ? transcript.language : input.language,
        transcript: transcript.text,
        words: transcript.words,
        gist_en: gist.gist_en.slice(0, 300),
        clip_path: clipPath,
        clip_start: span.start,
        clip_end: span.end,
        status: "transcribed",
      })
      .eq("id", noteId);
    if (updated.error) throw new Error(`note update failed: ${updated.error.message}`);

    return { noteId, transcript: transcript.text, clipSec: span.end - span.start };
  } catch (err) {
    await db.from("notes").update({ status: "failed" }).eq("id", noteId);
    throw err;
  }
}
