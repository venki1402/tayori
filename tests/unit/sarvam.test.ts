import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CapReachedError, CreditsExhaustedError, SarvamError, transcribe } from "@/lib/sarvam";
import { setUsageStore, startOfIstDay } from "@/lib/sarvam/usage";
import type { UsageRow } from "@/lib/sarvam/types";

// No test here reaches api.sarvam.ai: fetch is always replaced.
const audio = new Blob([new Uint8Array([1, 2, 3])], { type: "audio/mpeg" });
const opts = { language: "hi-IN" as const, durationSec: 30 };
const ctx = { ref: "test:1:stt" };

function fakeStore(spent = 0) {
  const rows: UsageRow[] = [];
  setUsageStore({
    spentTodayInr: async () => spent,
    record: async (row) => void rows.push(row),
  });
  return rows;
}

function reply(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.stubEnv("SARVAM_DAILY_CAP_INR", "50");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setUsageStore(null);
});

describe("mock mode", () => {
  it("is the default and sends nothing", async () => {
    vi.stubEnv("SARVAM_MOCK", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const rows = fakeStore();
    const result = await transcribe(audio, opts, ctx);
    expect(result.text.length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rows).toHaveLength(0);
  });
});

describe("live mode", () => {
  beforeEach(() => vi.stubEnv("SARVAM_MOCK", "0"));

  it("sends the documented request and logs one usage row", async () => {
    const fetchMock = vi.fn(async () =>
      reply(200, {
        transcript: "नमस्ते",
        language_code: "hi-IN",
        words: [{ text: "नमस्ते", start: 0.1, end: 0.6 }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const rows = fakeStore();

    const result = await transcribe(audio, opts, ctx);

    expect(result).toEqual({
      text: "नमस्ते",
      language: "hi-IN",
      words: [{ text: "नमस्ते", start: 0.1, end: 0.6 }],
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.sarvam.ai/speech-to-text");
    expect((init.headers as Record<string, string>)["api-subscription-key"]).toBe("test-key");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("language_code")).toBe("hi-IN");
    expect(form.get("timestamp_granularity")).toBe("word");
    expect(rows).toEqual([
      { api: "stt", model: "saaras:v4", units: 30, unit: "second", cost_inr: 0.245, ref: "test:1:stt" },
    ]);
  });

  it("refuses before sending when the daily cap would be passed", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fakeStore(49.9);
    await expect(transcribe(audio, opts, ctx)).rejects.toBeInstanceOf(CapReachedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("spends nothing when no cap is configured", async () => {
    vi.stubEnv("SARVAM_DAILY_CAP_INR", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    fakeStore(0);
    await expect(transcribe(audio, opts, ctx)).rejects.toBeInstanceOf(CapReachedError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not retry a 402 and logs nothing", async () => {
    const fetchMock = vi.fn(async () => reply(402));
    vi.stubGlobal("fetch", fetchMock);
    const rows = fakeStore();
    await expect(transcribe(audio, opts, ctx)).rejects.toBeInstanceOf(CreditsExhaustedError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(rows).toHaveLength(0);
  });

  it("does not retry a 400", async () => {
    const fetchMock = vi.fn(async () => reply(400, { error: { code: "invalid_request_error" } }));
    vi.stubGlobal("fetch", fetchMock);
    fakeStore();
    await expect(transcribe(audio, opts, ctx)).rejects.toBeInstanceOf(SarvamError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries a 429 at most twice", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => reply(429));
    vi.stubGlobal("fetch", fetchMock);
    fakeStore();
    const pending = transcribe(audio, opts, ctx).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    expect(await pending).toBeInstanceOf(SarvamError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe("cap day boundary", () => {
  it("resets at midnight in India", () => {
    expect(startOfIstDay(new Date("2026-12-26T20:00:00Z")).toISOString()).toBe(
      "2026-12-26T18:30:00.000Z",
    );
    expect(startOfIstDay(new Date("2026-12-26T10:00:00Z")).toISOString()).toBe(
      "2026-12-25T18:30:00.000Z",
    );
  });
});
