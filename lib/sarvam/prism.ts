import { SarvamError } from "./errors";
import { sarvamFetch } from "./http";
import { isMock } from "./mode";
import { MODELS, prismCostInr } from "./pricing";
import type { Ctx } from "./types";
import { assertUnderCap, recordUsage } from "./usage";

export type Question =
  | { type: "noul"; instructions: string; criteria?: { true: string; false: string } }
  | { type: "choice"; instructions: string; criteria: Record<string, string> }
  | { type: "score"; instructions: string; criteria: string[] };

export type Answer =
  /** noul: probability from 0 to 1 that the answer is yes. */
  | { type: "noul"; noul: number }
  | { type: "choice"; choice: string; confidence: number; probabilities: Record<string, number> }
  /** score: expected level, counted from 0 for the first level. */
  | { type: "score"; score: number; confidence: number; probabilities: Record<string, number> };

type PrismResponse = {
  answers?: Record<string, Answer>;
  usage?: { input_tokens?: number } | null;
};

/**
 * Sarvam Prism: several yes/no, pick-one or scale questions about one input,
 * answered with calibrated probabilities. No generation parameters are sent;
 * the API rejects them.
 * Docs: https://docs.sarvam.ai/api/token-factory/models/sarvam-prism.md
 */
export async function decide<K extends string>(
  state: string | Record<string, unknown>,
  questions: Record<K, Question>,
  ctx: Ctx,
  mock: () => Record<K, Answer>,
): Promise<Record<K, Answer>> {
  if (isMock()) return mock();

  const size = JSON.stringify(state).length + JSON.stringify(questions).length;
  const estimatedTokens = Math.ceil(size / 2);
  await assertUnderCap(prismCostInr(estimatedTokens));

  const json = (await sarvamFetch("/v2/systemone", () => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: MODELS.prism, state, questions }),
  }))) as PrismResponse;

  const tokens = json.usage?.input_tokens ?? estimatedTokens;
  await recordUsage({
    api: "prism",
    model: MODELS.prism,
    units: tokens,
    unit: "token",
    cost_inr: prismCostInr(tokens),
    ref: ctx.ref,
  });

  const answers = json.answers;
  for (const key of Object.keys(questions) as K[]) {
    if (answers?.[key]?.type !== questions[key].type) {
      throw new SarvamError(`Prism did not answer "${key}"`);
    }
  }
  return answers as Record<K, Answer>;
}
