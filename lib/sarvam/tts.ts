import { createHash } from "node:crypto";
import type { Lang } from "@/lib/languages";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SarvamError } from "./errors";
import { sarvamFetch } from "./http";
import { isMock } from "./mode";
import { MODELS, ttsCostInr } from "./pricing";
import type { Ctx } from "./types";
import { assertUnderCap, recordUsage } from "./usage";

export const TTS_MAX_CHARS = 2500;

export type SpeakOptions = { text: string; language: Lang; voice: string };
export type Spoken = { audioPath: string; cached: boolean };

/** Where generated speech is kept. Swapped for a fake in unit tests. */
export type SpeechStore = {
  find(hash: string): Promise<string | null>;
  save(row: {
    hash: string;
    language: Lang;
    voice: string;
    characters: number;
    audio: Uint8Array;
  }): Promise<string>;
};

const supabaseSpeechStore: SpeechStore = {
  async find(hash) {
    const { data, error } = await supabaseAdmin()
      .from("tts_cache")
      .select("audio_path")
      .eq("content_hash", hash)
      .maybeSingle();
    if (error) throw new Error(`tts_cache read failed: ${error.message}`);
    return (data?.audio_path as string | undefined) ?? null;
  },
  async save({ hash, language, voice, characters, audio }) {
    const audioPath = `tts/${hash}.mp3`;
    const upload = await supabaseAdmin()
      .storage.from("audio")
      .upload(audioPath, audio, { contentType: "audio/mpeg", upsert: true });
    if (upload.error) throw new Error(`speech upload failed: ${upload.error.message}`);
    const { error } = await supabaseAdmin().from("tts_cache").upsert({
      content_hash: hash,
      language,
      voice,
      audio_path: audioPath,
      characters,
    });
    if (error) throw new Error(`tts_cache write failed: ${error.message}`);
    return audioPath;
  },
};

let store: SpeechStore = supabaseSpeechStore;

export function setSpeechStore(next: SpeechStore | null): void {
  store = next ?? supabaseSpeechStore;
}

/** The cache key: same model, language, voice and text means same audio. */
export function speechHash(opts: SpeakOptions, model: string = MODELS.tts): string {
  return createHash("sha256")
    .update([model, opts.language, opts.voice, opts.text].join("\u0000"))
    .digest("hex");
}

/**
 * Bulbul text to speech, cached. A line that was spoken before in the same
 * voice is never paid for twice. Mock mode stores a silent clip instead.
 * Docs: https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api.md
 */
export async function speak(
  opts: SpeakOptions,
  ctx: Ctx,
  mockAudio?: (text: string) => Promise<Uint8Array>,
): Promise<Spoken> {
  if (opts.text.length === 0 || opts.text.length > TTS_MAX_CHARS) {
    throw new SarvamError(`speech text must be 1 to ${TTS_MAX_CHARS} characters`);
  }
  const mock = isMock();
  // Mock audio gets its own key so it can never be served as real speech.
  const hash = speechHash(opts, mock ? "mock" : MODELS.tts);

  const existing = await store.find(hash);
  if (existing) return { audioPath: existing, cached: true };

  const base = {
    hash,
    language: opts.language,
    voice: opts.voice,
    characters: opts.text.length,
  };

  if (mock) {
    if (!mockAudio) throw new SarvamError("mock speech needs a mockAudio generator");
    return { audioPath: await store.save({ ...base, audio: await mockAudio(opts.text) }), cached: false };
  }

  const cost = ttsCostInr(opts.text.length);
  await assertUnderCap(cost);

  const json = (await sarvamFetch("/text-to-speech", () => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      text: opts.text,
      language_code: opts.language,
      speaker: opts.voice,
      model: MODELS.tts,
      output_audio_codec: "mp3",
      enable_preprocessing: true,
    }),
  }))) as { audios?: string[] };

  await recordUsage({
    api: "tts",
    model: MODELS.tts,
    units: opts.text.length,
    unit: "character",
    cost_inr: cost,
    ref: ctx.ref,
  });

  const encoded = json.audios?.[0];
  if (!encoded) throw new SarvamError("Bulbul returned no audio");
  const audio = new Uint8Array(Buffer.from(encoded, "base64"));
  return { audioPath: await store.save({ ...base, audio }), cached: false };
}
