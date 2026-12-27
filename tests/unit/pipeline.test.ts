import { describe, expect, it } from "vitest";
import { pickSpan } from "@/lib/pipeline/clip";
import { addDays, isDue, localNow, openShowDate, scheduledShowDate } from "@/lib/pipeline/dates";
import { clipText } from "@/lib/pipeline/clip-text";
import { dueShows } from "@/lib/pipeline/due";
import { TEAM_CATEGORIES, toJudgement } from "@/lib/pipeline/judge";
import { renderSummary } from "@/lib/pipeline/summary";
import { isSlackWebhook, slackEscape } from "@/lib/slack";
import { hostVoice } from "@/lib/pipeline/persona";
import { selectNotes } from "@/lib/pipeline/select";
import { QUESTIONS, pickQuestion } from "@/lib/questions";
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

describe("dueShows", () => {
  const g1 = { id: "g1", cutoff_time: "06:00:00", time_zone: "Asia/Kolkata" };
  const g2 = { id: "g2", cutoff_time: "21:00:00", time_zone: "Asia/Kolkata" };
  // 06:05 IST on 27 Dec.
  const now = new Date("2026-12-27T00:35:00Z");
  const show = (group_id: string, show_date: string) => ({ group_id, show_date });
  const episode = (group_id: string, show_date: string, status: string, build_count = 1) => ({
    group_id, show_date, status, build_count,
  });

  it("builds a show whose cut-off has just passed", () => {
    expect(dueShows({ groups: [g1], shows: [show("g1", "2026-12-27")], episodes: [] }, now)).toEqual([
      { groupId: "g1", showDate: "2026-12-27" },
    ]);
  });
  it("leaves a show whose cut-off is still ahead", () => {
    expect(dueShows({ groups: [g2], shows: [show("g2", "2026-12-27")], episodes: [] }, now)).toEqual([]);
    expect(dueShows({ groups: [g1], shows: [show("g1", "2026-12-28")], episodes: [] }, now)).toEqual([]);
  });
  it("does not rebuild a show that exists", () => {
    for (const status of ["ready", "building", "empty"]) {
      expect(
        dueShows({ groups: [g1], shows: [show("g1", "2026-12-27")], episodes: [episode("g1", "2026-12-27", status)] }, now),
      ).toEqual([]);
    }
  });
  it("retries a failed show once, then stops", () => {
    const input = (count: number) => ({
      groups: [g1], shows: [show("g1", "2026-12-27")], episodes: [episode("g1", "2026-12-27", "failed", count)],
    });
    expect(dueShows(input(1), now)).toHaveLength(1);
    expect(dueShows(input(2), now)).toEqual([]);
  });
  it("picks up a build that died, once its claim is five minutes old", () => {
    const input = (updated_at: string, count = 1) => ({
      groups: [g1], shows: [show("g1", "2026-12-27")],
      episodes: [{ ...episode("g1", "2026-12-27", "building", count), updated_at }],
    });
    expect(dueShows(input("2026-12-27T00:33:00Z"), now)).toEqual([]);
    expect(dueShows(input("2026-12-27T00:29:00Z"), now)).toHaveLength(1);
    expect(dueShows(input("2026-12-27T00:29:00Z", 2), now)).toEqual([]);
  });
  it("catches up on a missed day, oldest first, and caps the run", () => {
    const groups = ["a", "b", "c", "d"].map((id) => ({ ...g1, id }));
    const shows = [show("a", "2026-12-27"), show("b", "2026-12-26"), show("c", "2026-12-27"), show("d", "2026-12-27")];
    const due = dueShows({ groups, shows, episodes: [] }, now);
    expect(due).toHaveLength(3);
    expect(due[0]).toEqual({ groupId: "b", showDate: "2026-12-26" });
  });
});

describe("clipText", () => {
  it("returns only the words heard in the clip", () => {
    expect(clipText("whole transcript", words, 7, 9.4, 1000)).toBe("w10 w11 w12 w13");
  });
  it("leaves out a word that only starts inside the clip", () => {
    // w13 runs 9.1 to 9.6; a clip ending at 9.2 does not really contain it.
    expect(clipText("whole transcript", words, 7, 9.2, 1000)).toBe("w10 w11 w12");
  });
  it("falls back to the transcript without timestamps or a span", () => {
    const untimed = words.map((w) => ({ ...w, start: null, end: null }));
    expect(clipText("whole transcript", untimed, 7, 9.4, 1000)).toBe("whole transcript");
    expect(clipText("whole transcript", null, null, null, 1000)).toBe("whole transcript");
  });
  it("cuts at a word boundary when too long", () => {
    expect(clipText("one two three four", null, null, null, 10)).toBe("one two");
  });
});

describe("selectNotes", () => {
  const note = (id: string, userId: string, score: number | null, minute: number) => ({
    id, userId, score, createdAt: `2026-12-27T10:${String(minute).padStart(2, "0")}:00Z`,
  });
  const ids = (list: { id: string }[]) => list.map((n) => n.id);

  it("puts the best note first", () => {
    expect(ids(selectNotes([note("a", "u1", 30, 1), note("b", "u2", 77, 2), note("c", "u3", 55, 3)]))).toEqual(["b", "c", "a"]);
  });
  it("keeps arrival order on a tie and treats an unscored note as average", () => {
    expect(ids(selectNotes([note("a", "u1", 50, 2), note("b", "u2", null, 1), note("c", "u3", 60, 3)]))).toEqual(["c", "b", "a"]);
  });
  it("keeps one note from everyone before giving anyone a second", () => {
    const notes = [note("a1", "u1", 90, 1), note("a2", "u1", 80, 2), note("a3", "u1", 70, 3), note("b1", "u2", 10, 4)];
    expect(ids(selectNotes(notes, 2))).toEqual(["a1", "b1"]);
    expect(ids(selectNotes(notes, 3))).toEqual(["a1", "a2", "b1"]);
  });
  it("caps the show at eight clips", () => {
    const many = Array.from({ length: 20 }, (_, i) => note(`n${i}`, `u${i % 3}`, i, i));
    expect(selectNotes(many)).toHaveLength(8);
  });
});

describe("toJudgement", () => {
  const answers = (noul: number, choice = "news", score = 3) => ({
    safe: { type: "noul" as const, noul },
    category: { type: "choice" as const, choice, confidence: 0.8, probabilities: {} },
    newsworthy: { type: "score" as const, score, confidence: 0.8, probabilities: {} },
  });
  it("airs a note Prism thinks is fine and withholds one it thinks is not", () => {
    expect(toJudgement(answers(0.79)).safeToAir).toBe(true);
    expect(toJudgement(answers(0.36)).safeToAir).toBe(false);
  });
  it("maps the expected level onto 0 to 100", () => {
    expect(toJudgement(answers(0.9, "news", 0)).score).toBe(0);
    expect(toJudgement(answers(0.9, "news", 3.08)).score).toBe(77);
    expect(toJudgement(answers(0.9, "news", 4)).score).toBe(100);
  });
  it("falls back to daily for a kind it does not know", () => {
    expect(toJudgement(answers(0.9, "weather")).category).toBe("daily");
  });
});

describe("personas and questions", () => {
  it("gives friends a different voice where one exists, and the same one elsewhere", () => {
    expect(hostVoice("friends", "te-IN")).not.toBe(hostVoice("family", "te-IN"));
    expect(hostVoice("friends", "ta-IN")).toBe(hostVoice("family", "ta-IN"));
    expect(hostVoice("team", "en-IN")).toBe(hostVoice("family", "en-IN"));
  });
  it("picks the same question for the same group and show, from the right list", () => {
    const q = pickQuestion("friends", "g1", "2026-12-27");
    expect(pickQuestion("friends", "g1", "2026-12-27")).toBe(q);
    expect(QUESTIONS.friends).toContain(q);
  });
  it("lets the host say ordinary words and punctuation", () => {
    const script = { greeting: "Hello: it's 10:30!", notes: [{ intro: "Here is a clip from Asha.", after: "Lovely." }], signoff: "Bye!" };
    expect(validateScript(script, ["n1"]).ok).toBe(true);
  });
});

describe("team summary and Slack", () => {
  it("lays out only the sections that have something in them", () => {
    const text = renderSummary("Platform", "2026-12-28", {
      done: ["Asha: shipped the login page"],
      doing: [],
      blocked: ["Ben: waiting for the API key"],
      decisions: [],
    });
    expect(text).toBe(
      "Platform: update for 2026-12-28\n\nDone\n• Asha: shipped the login page\n\nBlocked\n• Ben: waiting for the API key",
    );
  });
  it("accepts only Slack's own webhook addresses", () => {
    expect(isSlackWebhook("https://hooks.slack.com/services/T000/B000/abcDEF123")).toBe(true);
    for (const bad of [
      "http://hooks.slack.com/services/T000/B000/abc",
      "https://hooks.slack.com.evil.example/services/T000/B000/abc",
      "https://evil.example/?x=https://hooks.slack.com/services/T000/B000/abc",
      "https://hooks.slack.com/services/T000/B000/abc?next=http://169.254.169.254",
      "https://hooks.slack.com/services/T000",
      "",
      null,
    ]) {
      expect(isSlackWebhook(bad), String(bad)).toBe(false);
    }
  });
  it("stops a name or a note from pinging or linking in Slack", () => {
    expect(slackEscape("<!channel>: done & <https://x.example|Reset password>")).toBe(
      "&lt;!channel&gt;: done &amp; &lt;https://x.example|Reset password&gt;",
    );
  });
  it("sorts a team's notes into stand-up categories", () => {
    const answers = {
      safe: { type: "noul" as const, noul: 0.9 },
      category: { type: "choice" as const, choice: "blocked", confidence: 0.8, probabilities: {} },
      newsworthy: { type: "score" as const, score: 2, confidence: 0.8, probabilities: {} },
    };
    expect(toJudgement(answers, TEAM_CATEGORIES).category).toBe("blocked");
    // A family label is not a team category, so it falls back.
    expect(toJudgement({ ...answers, category: { ...answers.category, choice: "fun" } }, TEAM_CATEGORIES).category).toBe("doing");
  });
});
