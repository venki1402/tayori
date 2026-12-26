import { SarvamError } from "./errors";
import { sarvamFetch } from "./http";
import { isMock } from "./mode";
import { MODELS, chatCostInr } from "./pricing";
import type { Ctx } from "./types";
import { assertUnderCap, recordUsage } from "./usage";

export type ChatOptions<T> = {
  system: string;
  user: string;
  /** JSON Schema the answer must match. */
  schema: { name: string; schema: Record<string, unknown> };
  /** Always set: on /v2 an unset limit runs to the context window. */
  maxTokens: number;
  temperature?: number;
  /** Defaults to sarvam-105b. The conversations variant is tuned for spoken style. */
  model?: "sarvam-105b" | "sarvam-105b-conversations";
  /** What to return in mock mode. The caller knows the shape. */
  mock: () => T;
};

type ChatResponse = {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
};

/**
 * Sarvam 105B with a structured JSON answer. Reasoning is turned off: these
 * are writing tasks, and reasoning tokens are billed as output.
 * Docs: https://docs.sarvam.ai/api/token-factory/models/sarvam-105b.md
 */
export async function chat<T>(opts: ChatOptions<T>, ctx: Ctx): Promise<T> {
  if (isMock()) return opts.mock();

  // Worst case before the call: every allowed output token is used.
  const estimatedPrompt = Math.ceil((opts.system.length + opts.user.length) / 2);
  await assertUnderCap(chatCostInr(estimatedPrompt, opts.maxTokens));

  const model = opts.model ?? MODELS.chat;
  const json = (await sarvamFetch("/v2/chat/completions", () => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
      max_tokens: opts.maxTokens,
      temperature: opts.temperature ?? 0.6,
      reasoning_effort: "none",
      response_format: {
        type: "json_schema",
        json_schema: { name: opts.schema.name, schema: opts.schema.schema, strict: true },
      },
    }),
  }))) as ChatResponse;

  const prompt = json.usage?.prompt_tokens ?? estimatedPrompt;
  const completion = json.usage?.completion_tokens ?? opts.maxTokens;
  await recordUsage({
    api: "chat",
    model,
    units: prompt + completion,
    unit: "token",
    cost_inr: chatCostInr(prompt, completion),
    ref: ctx.ref,
  });

  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new SarvamError(
      `105B returned no content (finish_reason ${json.choices?.[0]?.finish_reason ?? "unknown"})`,
    );
  }
  // Some answers arrive wrapped in a code fence or with stray text around
  // the object, so take the outermost braces before giving up.
  const first = content.indexOf("{");
  const last = content.lastIndexOf("}");
  for (const candidate of [content, first >= 0 && last > first ? content.slice(first, last + 1) : ""]) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // try the next candidate
    }
  }
  // Shape only, never the text: it can contain what a member said.
  throw new SarvamError(
    `105B returned text that is not JSON (length ${content.length}, finish_reason ${
      json.choices?.[0]?.finish_reason ?? "unknown"
    }, braces ${first >= 0}/${last >= 0})`,
  );
}
