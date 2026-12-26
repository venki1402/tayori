import type { Lang } from "@/lib/languages";
import { SarvamError } from "./errors";
import { sarvamFetch } from "./http";
import { isMock } from "./mode";
import { MODELS, translateCostInr } from "./pricing";
import type { Ctx } from "./types";
import { assertUnderCap, recordUsage } from "./usage";

export const TRANSLATE_MAX_CHARS = 1000;

/**
 * Mayura translation between two of the 11 languages, in an everyday
 * spoken register. One request, 1,000 characters at most.
 * Docs: https://docs.sarvam.ai/api/api-guides-tutorials/text-processing/translation.md
 */
export async function translate(
  opts: { text: string; from: Lang; to: Lang; mode?: "formal" | "modern-colloquial" | "classic-colloquial" },
  ctx: Ctx,
): Promise<string> {
  const text = opts.text.trim();
  if (!text || text.length > TRANSLATE_MAX_CHARS) {
    throw new SarvamError(`translation text must be 1 to ${TRANSLATE_MAX_CHARS} characters`);
  }
  if (opts.from === opts.to) return text;
  if (isMock()) return `[${opts.to}] ${text}`;

  const cost = translateCostInr(text.length);
  await assertUnderCap(cost);

  const json = (await sarvamFetch("/translate", () => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      input: text,
      source_language_code: opts.from,
      target_language_code: opts.to,
      model: MODELS.translate,
      mode: opts.mode ?? "modern-colloquial",
    }),
  }))) as { translated_text?: string };

  await recordUsage({
    api: "translate",
    model: MODELS.translate,
    units: text.length,
    unit: "character",
    cost_inr: cost,
    ref: ctx.ref,
  });

  if (!json.translated_text) throw new SarvamError("Mayura returned no text");
  return json.translated_text;
}
