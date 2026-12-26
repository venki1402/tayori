import { randomUUID } from "node:crypto";
import { AudioError, MAX_UPLOAD_BYTES, toMp3 } from "@/lib/audio/ffmpeg";
import { requirePasscode } from "@/lib/guard";
import { isLang } from "@/lib/languages";
import {
  CapReachedError,
  CreditsExhaustedError,
  SarvamError,
  isMock,
  transcribe,
} from "@/lib/sarvam";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

/**
 * Phase 0 smoke test: recording in, transcript out.
 * Passcode -> convert to MP3 -> store -> Saaras -> transcript.
 */
export async function POST(request: Request) {
  const denied = requirePasscode(request);
  if (denied) return denied;

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 4096) {
    return Response.json({ error: "Recording is too large" }, { status: 413 });
  }
  const form = await request.formData();
  const file = form.get("audio");
  const language = form.get("language");
  if (!(file instanceof Blob) || file.size === 0) {
    return Response.json({ error: "No audio received" }, { status: 400 });
  }
  if (!isLang(language)) {
    return Response.json({ error: "Pick a language" }, { status: 400 });
  }

  try {
    // One format for every phone, and the file Saaras times its words against
    // is the same file clips are later cut from.
    const { mp3, durationSec } = await toMp3(new Uint8Array(await file.arrayBuffer()));

    const id = randomUUID();
    const path = `smoke/${id}.mp3`;
    const storage = supabaseAdmin().storage.from("audio");
    const upload = await storage.upload(path, mp3, { contentType: "audio/mpeg" });
    if (upload.error) {
      return Response.json({ error: "Could not store the recording" }, { status: 502 });
    }
    const signed = await storage.createSignedUrl(path, 600);

    const result = await transcribe(
      new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }),
      { language, durationSec },
      { ref: `smoke:${id}:stt` },
    );

    return Response.json({
      transcript: result.text,
      language: result.language,
      wordCount: result.words.length,
      timedWords: result.words.filter((w) => w.start !== null).length,
      durationSec,
      audioUrl: signed.data?.signedUrl ?? null,
      mock: isMock(),
    });
  } catch (err) {
    if (err instanceof AudioError) {
      return Response.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof CapReachedError) {
      return Response.json(
        { error: "Transcription is paused: today's spending cap is reached." },
        { status: 503 },
      );
    }
    if (err instanceof CreditsExhaustedError) {
      return Response.json(
        { error: "Transcription is paused: Sarvam credits have run out." },
        { status: 503 },
      );
    }
    if (err instanceof SarvamError) {
      console.error(err.message); // status and error code only, never content
      return Response.json({ error: "Transcription failed. Try again." }, { status: 502 });
    }
    throw err;
  }
}
