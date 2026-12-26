import { sarvamFetch } from "./http";
import { MOCK_TRANSCRIPT } from "./mock";
import { MODELS, sttCostInr } from "./pricing";
import type { Ctx, TranscribeOptions, Transcript, Word } from "./types";
import { assertUnderCap, recordUsage } from "./usage";
import { isMock } from "./mode";

type SttResponse = {
  transcript?: string;
  language_code?: string | null;
  words?: Word[];
};

/**
 * Saaras speech to text with word timestamps. One request, 30 seconds max.
 * Docs: https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api.md
 */
export async function transcribe(
  audio: Blob,
  opts: TranscribeOptions,
  ctx: Ctx,
): Promise<Transcript> {
  if (isMock()) {
    // Saaras reports the language it heard; the mock reports the one asked for.
    return opts.language === "unknown" ? MOCK_TRANSCRIPT : { ...MOCK_TRANSCRIPT, language: opts.language };
  }

  const cost = sttCostInr(opts.durationSec);
  await assertUnderCap(cost);

  const json = (await sarvamFetch("/speech-to-text", () => {
    const form = new FormData();
    form.append("file", audio, opts.filename ?? "note.mp3");
    form.append("model", MODELS.stt);
    form.append("mode", "transcribe");
    form.append("language_code", opts.language);
    form.append("timestamp_granularity", "word");
    return { method: "POST", body: form };
  })) as SttResponse;

  await recordUsage({
    api: "stt",
    model: MODELS.stt,
    units: Math.ceil(opts.durationSec),
    unit: "second",
    cost_inr: cost,
    ref: ctx.ref,
  });

  return {
    text: json.transcript ?? "",
    language: json.language_code ?? null,
    words: json.words ?? [],
  };
}
