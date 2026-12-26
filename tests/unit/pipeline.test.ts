import { describe, expect, it } from "vitest";
import { pickSpan } from "@/lib/pipeline/clip";
import { addDays, isDue, localNow, openShowDate, scheduledShowDate } from "@/lib/pipeline/dates";
import { validateScript } from "@/lib/pipeline/script";
import type { Word } from "@/lib/sarvam";

// 40 words, one every 0.7 s: a 28-second note.
const words: Word[] = Array.from({ length: 40 }, (_, i) => ({
  text: `w${i}`,
  start: i * 0.7,
  end: i * 0.7 + 0.5,
}));

describe("pickSpan", () => {
  // The same note, with a sentence ending every 8th word (every 5.6 s).
  const sentences: Word[] = words.map((w, i) => ({ ...w, text: i % 8 === 7 ? `${w.text}.` : w.text }));
  const length = (s: { start: number; end: number }) => Math.round((s.end - s.start) * 100) / 100;

  it("uses the chosen words with padding when no sentence end is in reach", () => {
    expect(pickSpan(words, 10, 19, 28)).toEqual({ start: 6.85, end: 14.15 });
  });
  it("runs on to the end of the sentence", () => {
    // Chosen 8..12; the sentence ends at word 15.
    const span = pickSpan(sentences, 8, 12, 28);
    expect(span).toEqual({ start: 5.45, end: 11.35 });
  });
  it("leaves a choice alone when it already ends a sentence", () => {
    expect(pickSpan(sentences, 8, 15, 28).end).toBe(11.35);
  });
  it("comes back to a sentence end when the choice is too long", () => {
    // Chosen 0..39 is 28 s; the latest sentence end within 12 s is word 15.
    expect(pickSpan(sentences, 0, 39, 28)).toEqual({ start: 0, end: 11.35 });
  });
  it("cuts at the target length when there is no sentence end to use", () => {
    expect(length(pickSpan(words, 0, 39, 28))).toBe(8);
  });
  it("never exceeds the maximum", () => {
    for (let first = 0; first < 40; first += 3) {
      for (let last = first; last < 40; last += 5) {
        expect(length(pickSpan(sentences, first, last, 28))).toBeLessThanOrEqual(12);
        expect(length(pickSpan(sentences, first, last, 28))).toBeGreaterThanOrEqual(4);
      }
    }
  });
  it("airs a short note whole", () => {
    expect(pickSpan(words.slice(0, 8), 2, 3, 6)).toEqual({ start: 0, end: 6 });
  });
  it("stretches a span that is too short", () => {
    expect(length(pickSpan(words, 10, 10, 28))).toBeGreaterThanOrEqual(4);
  });
  it("stretches backwards at the end of the note", () => {
    const span = pickSpan(words, 39, 39, 28);
    expect(span.end).toBe(28);
    expect(length(span)).toBeGreaterThanOrEqual(4);
  });
  it("falls back to the opening when timestamps are missing", () => {
    const untimed = words.map((w) => ({ ...w, start: null, end: null }));
    expect(pickSpan(untimed, 5, 12, 28)).toEqual({ start: 0, end: 8 });
  });
  it("falls back when the model's indexes make no sense", () => {
    expect(pickSpan(words, 30, 5, 28)).toEqual({ start: 0, end: 8 });
    expect(pickSpan(words, 0, 999, 28)).toEqual({ start: 0, end: 8 });
  });
  it("recognises the danda as a sentence end", () => {
    const hindi: Word[] = words.map((w, i) => ({ ...w, text: i === 15 ? "बनाया।" : w.text }));
    expect(pickSpan(hindi, 8, 12, 28).end).toBe(11.35);
  });
});

describe("validateScript", () => {
  const entry = (intro = "Here is someone.", after = "Lovely.") => ({ intro, after });
  const good = { greeting: "Hello!", notes: [entry("First up."), entry("Next up.")], signoff: "Bye!" };

  it("lays the parts out in airing order", () => {
    expect(validateScript(good, ["n1", "n2"])).toEqual({
      ok: true,
      segments: [
        { type: "host", text: "Hello! First up." },
        { type: "clip", note: "n1" },
        { type: "host", text: "Lovely. Next up." },
        { type: "clip", note: "n2" },
        { type: "host", text: "Lovely. Bye!" },
      ],
    });
  });
  it("accepts lines in Telugu script", () => {
    const telugu = { greeting: "నమస్కారం!", notes: [entry("ఇప్పుడు వెంకి.", "భలే.")], signoff: "సెలవు!" };
    expect(validateScript(telugu, ["n1"]).ok).toBe(true);
  });
  it.each([
    ["too few notes", { ...good, notes: [entry()] }],
    ["too many notes", { ...good, notes: [entry(), entry(), entry()] }],
    ["an empty introduction", { ...good, notes: [entry(" "), entry()] }],
    ["an empty reaction", { ...good, notes: [entry("Hi.", ""), entry()] }],
    ["no greeting", { ...good, greeting: "" }],
    ["no sign-off", { ...good, signoff: undefined }],
    ["a line that is too long", { ...good, greeting: "x".repeat(301) }],
    ["an internal label read aloud", { ...good, notes: [entry("Hi.", "Listeners understand the clip: no. Nice."), entry()] }],
    ["a note key read aloud", { ...good, notes: [entry("Now n1 plays."), entry()] }],
    ["something that is not a script", { nope: true }],
  ])("rejects %s", (_name, raw) => {
    expect(validateScript(raw, ["n1", "n2"]).ok).toBe(false);
  });
});

describe("show dates", () => {
  const group = { cutoff_time: "06:00:00", time_zone: "Asia/Kolkata" };
  // 05:59 IST on 27 Dec is 00:29 UTC; 06:01 IST is 00:31 UTC.
  const before = new Date("2026-12-27T00:29:00Z");
  const after = new Date("2026-12-27T00:31:00Z");

  it("reads the clock in the group's time zone", () => {
    expect(localNow(new Date("2026-12-26T19:00:00Z"), "Asia/Kolkata")).toEqual({ date: "2026-12-27", minutes: 30 });
    expect(localNow(new Date("2026-12-26T19:00:00Z"), "America/New_York")).toEqual({ date: "2026-12-26", minutes: 14 * 60 });
  });
  it("puts a note before the cut-off in today's show", () => {
    expect(scheduledShowDate(group, before)).toBe("2026-12-27");
  });
  it("puts a note after the cut-off in tomorrow's show", () => {
    expect(scheduledShowDate(group, after)).toBe("2026-12-28");
  });
  it("puts a late-evening note in the next morning's show", () => {
    expect(scheduledShowDate(group, new Date("2026-12-26T16:00:00Z"))).toBe("2026-12-27");
  });
  it("skips a show the owner already closed", () => {
    expect(openShowDate(group, ["2026-12-27"], before)).toBe("2026-12-28");
    expect(openShowDate(group, ["2026-12-27", "2026-12-28"], before)).toBe("2026-12-29");
    expect(openShowDate(group, ["2026-12-25"], before)).toBe("2026-12-27");
  });
  it("knows when a show is due", () => {
    expect(isDue(group, "2026-12-27", before)).toBe(false);
    expect(isDue(group, "2026-12-27", after)).toBe(true);
    expect(isDue(group, "2026-12-26", before)).toBe(true);
    expect(isDue(group, "2026-12-28", after)).toBe(false);
  });
  it("adds days across a year end", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
