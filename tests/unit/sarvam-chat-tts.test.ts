import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CapReachedError, SarvamError, chat, decide, speak, translate } from "@/lib/sarvam";
import { setSpeechStore, speechHash } from "@/lib/sarvam/tts";
import { setUsageStore } from "@/lib/sarvam/usage";
import type { UsageRow } from "@/lib/sarvam/types";

// No test here reaches api.sarvam.ai: fetch is always replaced.
const ctx = { ref: "test:1" };
const line = { text: "నమస్కారం", language: "te-IN" as const, voice: "kavitha_te_conversation" };

function fakeUsage(spent = 0) {
  const rows: UsageRow[] = [];
  setUsageStore({ spentTodayInr: async () => spent, record: async (row) => void rows.push(row) });
  return rows;
}

function fakeSpeech(initial: Record<string, string> = {}) {
  const saved = new Map(Object.entries(initial));
  setSpeechStore({
    find: async (hash) => saved.get(hash) ?? null,
    save: async ({ hash }) => {
      saved.set(hash, `tts/${hash}.mp3`);
      return `tts/${hash}.mp3`;
    },
  });
  return saved;
}

const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.stubEnv("SARVAM_DAILY_CAP_INR", "50");
  vi.stubEnv("SARVAM_MOCK", "0");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setUsageStore(null);
  setSpeechStore(null);
});

describe("speak", () => {
  it("pays once, then serves the same line from the cache", async () => {
    const fetchMock = vi.fn(async () => reply(200, { audios: [Buffer.from("mp3").toString("base64")] }));
    vi.stubGlobal("fetch", fetchMock);
    const rows = fakeUsage();
    fakeSpeech();

    const first = await speak(line, ctx);
    const second = await speak(line, ctx);

    expect(first.cached).toBe(false);
    expect(second).toEqual({ audioPath: first.audioPath, cached: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(rows).toEqual([
      { api: "tts", model: "bulbul:v4-flash", units: 8, unit: "character", cost_inr: 0.016, ref: "test:1" },
    ]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/text-to-speech");
    expect(JSON.parse(init.body as string)).toMatchObject({
      text: "నమస్కారం",
      language_code: "te-IN",
      speaker: "kavitha_te_conversation",
      model: "bulbul:v4-flash",
      output_audio_codec: "mp3",
    });
  });

  it("keys the cache on text, language and voice", () => {
    const base = speechHash(line);
    expect(speechHash({ ...line })).toBe(base);
    expect(speechHash({ ...line, text: "నమస్తే" })).not.toBe(base);
    expect(speechHash({ ...line, voice: "venkat_te_narration" })).not.toBe(base);
    expect(speechHash({ ...line, language: "hi-IN" })).not.toBe(base);
  });

  it("never serves mock audio as real speech", async () => {
    vi.stubEnv("SARVAM_MOCK", "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const saved = fakeSpeech();
    const mocked = await speak(line, ctx, async () => new Uint8Array([1]));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(saved.has(speechHash(line))).toBe(false);
    expect(mocked.audioPath).not.toContain(speechHash(line));
  });

  it("refuses before sending when the cap would be passed", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fakeUsage(50);
    fakeSpeech();
    await expect(speak(line, ctx)).rejects.toBeInstanceOf(CapReachedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses text over the 2,500 character limit", async () => {
    fakeUsage();
    fakeSpeech();
    await expect(speak({ ...line, text: "x".repeat(2501) }, ctx)).rejects.toBeInstanceOf(SarvamError);
  });
});

describe("chat", () => {
  const opts = {
    system: "s",
    user: "u",
    schema: { name: "thing", schema: { type: "object" } },
    maxTokens: 200,
    mock: () => ({ mocked: true }),
  };

  it("sends a bounded request with reasoning off and logs token cost", async () => {
    const fetchMock = vi.fn(async () =>
      reply(200, {
        choices: [{ message: { content: '{"a":1}' }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1000, completion_tokens: 400 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const rows = fakeUsage();

    expect(await chat<unknown>(opts, ctx)).toEqual({ a: 1 });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/v2/chat/completions");
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: "sarvam-105b",
      max_tokens: 200,
      reasoning_effort: "none",
      response_format: { type: "json_schema", json_schema: { name: "thing" } },
    });
    // 1000 in at ₹10/M plus 400 out at ₹25/M.
    expect(rows).toEqual([
      { api: "chat", model: "sarvam-105b", units: 1400, unit: "token", cost_inr: 0.02, ref: "test:1" },
    ]);
  });

  it("logs the spend even when the answer is unusable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      reply(200, {
        choices: [{ message: { content: "not json" } }],
        usage: { prompt_tokens: 10, completion_tokens: 10 },
      }),
    ));
    const rows = fakeUsage();
    await expect(chat(opts, ctx)).rejects.toBeInstanceOf(SarvamError);
    expect(rows).toHaveLength(1);
  });

  it("reads an answer wrapped in a code fence", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      reply(200, {
        choices: [{ message: { content: '```json\n{"a":1}\n```' } }],
        usage: { prompt_tokens: 10, completion_tokens: 10 },
      }),
    ));
    fakeUsage();
    expect(await chat<unknown>(opts, ctx)).toEqual({ a: 1 });
  });

  it("returns the caller's fixture in mock mode", async () => {
    vi.stubEnv("SARVAM_MOCK", "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await chat(opts, ctx)).toEqual({ mocked: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("translate", () => {
  it("sends the documented request and logs the characters", async () => {
    const fetchMock = vi.fn(async () => reply(200, { translated_text: "Hello" }));
    vi.stubGlobal("fetch", fetchMock);
    const rows = fakeUsage();
    expect(await translate({ text: "నమస్కారం", from: "te-IN", to: "en-IN" }, ctx)).toBe("Hello");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/translate");
    expect(JSON.parse(init.body as string)).toEqual({
      input: "నమస్కారం",
      source_language_code: "te-IN",
      target_language_code: "en-IN",
      model: "mayura:v1",
      mode: "modern-colloquial",
    });
    expect(rows).toEqual([
      { api: "translate", model: "mayura:v1", units: 8, unit: "character", cost_inr: 0.016, ref: "test:1" },
    ]);
  });
  it("does not call out when both languages are the same", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await translate({ text: "hi", from: "en-IN", to: "en-IN" }, ctx)).toBe("hi");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("refuses text over the 1,000 character limit", async () => {
    await expect(translate({ text: "x".repeat(1001), from: "te-IN", to: "en-IN" }, ctx)).rejects.toBeInstanceOf(SarvamError);
  });
});

describe("decide", () => {
  const questions = {
    ok: { type: "noul" as const, instructions: "Fine to play?" },
    level: { type: "score" as const, instructions: "How big?", criteria: ["small", "big"] },
  };
  const mock = () => ({
    ok: { type: "noul" as const, noul: 1 },
    level: { type: "score" as const, score: 0, confidence: 1, probabilities: {} },
  });

  it("sends only model, state and questions, and logs input tokens", async () => {
    const fetchMock = vi.fn(async () =>
      reply(200, {
        answers: {
          ok: { type: "noul", noul: 0.91 },
          level: { type: "score", score: 0.8, confidence: 0.6, probabilities: { "0": 0.2, "1": 0.8 } },
        },
        usage: { input_tokens: 500, output_tokens: 0 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const rows = fakeUsage();
    const answers = await decide("a note", questions, ctx, mock);
    expect(answers.ok).toEqual({ type: "noul", noul: 0.91 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/v2/systemone");
    // Anything else, such as temperature, is rejected by the API with a 422.
    expect(Object.keys(JSON.parse(init.body as string))).toEqual(["model", "state", "questions"]);
    expect(rows).toEqual([
      { api: "prism", model: "sarvam-prism", units: 500, unit: "token", cost_inr: 0.002, ref: "test:1" },
    ]);
  });
  it("fails when a question comes back unanswered", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(200, { answers: { ok: { type: "noul", noul: 0.9 } } })));
    fakeUsage();
    await expect(decide("a note", questions, ctx, mock)).rejects.toBeInstanceOf(SarvamError);
  });
});

describe("failures that must not be retried", () => {
  const note = {
    id: "n", transcript: "hello", gist_en: "Said hello.", language: "en-IN" as const,
    clip_path: "clips/n.mp3", clip_start: 0, clip_end: 5, speaker: "Asha", category: null,
  };
  const show = { name: "Home", type: "family" as const, question: null, missed: [], streakMilestone: null };

  it("stops a script at the cap instead of counting it as a bad answer", async () => {
    const { writeScript } = await import("@/lib/pipeline/episode");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    let checks = 0;
    setUsageStore({ spentTodayInr: async () => (checks++, 50), record: async () => {} });

    await expect(writeScript([note], "en-IN", show, "ep")).rejects.toBeInstanceOf(CapReachedError);
    expect(checks).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a request that never answers as Sarvam being down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new DOMException("The operation timed out", "TimeoutError");
    }));
    fakeUsage();
    fakeSpeech();
    const failure = await speak(line, ctx).catch((err: unknown) => err);
    expect(failure).toBeInstanceOf(SarvamError);
    expect((failure as SarvamError).status).toBe(504);
  });
});
