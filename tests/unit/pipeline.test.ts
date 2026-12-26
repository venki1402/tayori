import { describe, expect, it } from "vitest";
import { pickSpan } from "@/lib/pipeline/clip";
import { istDate } from "@/lib/pipeline/dates";
import { validateScript } from "@/lib/pipeline/script";
import type { Word } from "@/lib/sarvam";

// 40 words, one every 0.7 s: a 28-second note.
const words: Word[] = Array.from({ length: 40 }, (_, i) => ({
  text: `w${i}`,
  start: i * 0.7,
  end: i * 0.7 + 0.5,
}));

describe("pickSpan", () => {
  it("uses the chosen words with a little padding", () => {
    expect(pickSpan(words, 10, 19, 28)).toEqual({ start: 6.85, end: 13.95 });
  });
  it("airs a short note whole", () => {
    expect(pickSpan(words.slice(0, 8), 2, 3, 6)).toEqual({ start: 0, end: 6 });
  });
  it("trims a span that is too long", () => {
    const span = pickSpan(words, 0, 39, 28);
    expect(span.end - span.start).toBe(8);
  });
  it("stretches a span that is too short", () => {
    const span = pickSpan(words, 10, 10, 28);
    expect(span.end - span.start).toBeGreaterThanOrEqual(4);
  });
  it("stretches backwards at the end of the note", () => {
    const span = pickSpan(words, 39, 39, 28);
    expect(span.end).toBe(28);
    expect(span.end - span.start).toBeGreaterThanOrEqual(4);
  });
  it("falls back to the opening when timestamps are missing", () => {
    const untimed = words.map((w) => ({ ...w, start: null, end: null }));
    expect(pickSpan(untimed, 5, 12, 28)).toEqual({ start: 0, end: 8 });
  });
  it("falls back when the model's indexes make no sense", () => {
    expect(pickSpan(words, 30, 5, 28)).toEqual({ start: 0, end: 8 });
    expect(pickSpan(words, 0, 999, 28)).toEqual({ start: 0, end: 8 });
  });
});

describe("validateScript", () => {
  const host = (text: string) => ({ type: "host", text, note: "" });
  const clip = (note: string) => ({ type: "clip", text: "", note });
  const good = { segments: [host("hello"), clip("n1"), host("next"), clip("n2"), host("bye")] };

  it("accepts a well-formed script", () => {
    const result = validateScript(good, ["n1", "n2"]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.segments).toHaveLength(5);
  });
  it.each([
    ["a missing note", { segments: [host("a"), clip("n1"), host("b")] }],
    ["a note aired twice", { segments: [host("a"), clip("n1"), host("a"), clip("n1"), host("a"), clip("n2"), host("b")] }],
    ["an unknown note", { segments: [host("a"), clip("n1"), host("a"), clip("n9"), host("b")] }],
    ["an empty host line", { segments: [host(" "), clip("n1"), host("a"), clip("n2"), host("b")] }],
    ["a clip with no introduction", { segments: [host("a"), clip("n1"), clip("n2"), host("b")] }],
    ["no host opening", { segments: [clip("n1"), host("a"), clip("n2"), host("b")] }],
    ["no host closing", { segments: [host("a"), clip("n1"), host("a"), clip("n2")] }],
    ["too much host speech", { segments: [...Array.from({ length: 5 }, () => host("x".repeat(390))), clip("n1"), host("a"), clip("n2"), host("b")] }],
    ["something that is not a script", { nope: true }],
  ])("rejects %s", (_name, raw) => {
    expect(validateScript(raw, ["n1", "n2"]).ok).toBe(false);
  });
});

describe("istDate", () => {
  it("rolls over at midnight in India, not UTC", () => {
    expect(istDate(new Date("2026-12-26T18:29:00Z"))).toBe("2026-12-26");
    expect(istDate(new Date("2026-12-26T18:31:00Z"))).toBe("2026-12-27");
  });
});
