import { describe, expect, it } from "vitest";
import { MAX_BUILDS_PER_SHOW } from "@/lib/limits";
import { planCopy, type Template } from "@/lib/server/demo";

// A template seeded a week ago: shows on the 20th, 21st and 22nd, and two
// notes waiting for the 23rd.
const note = (id: string, user: string, date: string, extra: Record<string, unknown> = {}) => ({
  id, group_id: "tpl", user_id: user, show_date: date, status: "transcribed",
  audio_path: `notes/${id}.mp3`, clip_path: `clips/${id}.mp3`, transcript: `said ${id}`,
  reply_to_note_id: null, copied_from: null, created_at: "2026-12-22T10:00:00Z", ...extra,
});
const episode = (id: string, date: string, headline: string) => ({
  id, group_id: "tpl", show_date: date, status: "ready", headline_note_id: headline, build_count: 1,
  streak: 1, summary: null, summary_posted_at: "2026-12-22T10:00:00Z", copied_from: null,
  created_at: "2026-12-22T10:00:00Z", updated_at: "2026-12-22T10:00:00Z",
});
const variant = (episodeId: string, language: string, noteId: string) => ({
  episode_id: episodeId, language, mp3_path: "mp3/x.mp3", duration_sec: null,
  manifest: {
    episode_id: episodeId, lang: language,
    segments: [
      { type: "host", audio: "tts/a.mp3", text: "hello" },
      { type: "clip", note_id: noteId, audio: `clips/${noteId}.mp3`, speaker: "Asha", start: 0, end: 6 },
    ],
  },
});
const template: Template = {
  group: { id: "tpl", name: "The Rao family", type: "family", cutoff_time: "06:00:00", time_zone: "Asia/Kolkata" },
  members: [{ user_id: "asha" }, { user_id: "ravi" }],
  notes: [
    note("n1", "asha", "2026-12-20"),
    note("n2", "ravi", "2026-12-21"),
    note("n3", "asha", "2026-12-22", { reply_to_note_id: "n2" }),
    note("n4", "ravi", "2026-12-23"),
    note("n5", "asha", "2026-12-23"),
    note("bad", "asha", "2026-12-23", { status: "failed" }),
  ],
  episodes: [episode("e3", "2026-12-22", "n3"), episode("e1", "2026-12-20", "n1"), episode("e2", "2026-12-21", "n2")],
  variants: [variant("e1", "en-IN", "n1"), variant("e2", "en-IN", "n2"), variant("e3", "en-IN", "n3"), variant("e3", "hi-IN", "n3")],
  prompts: [{ show_date: "2026-12-22", question: "What made you smile?" }, { show_date: "2026-12-23", question: "Who helped you?" }],
};

let counter = 0;
const plan = (now: string) => {
  counter = 0;
  return planCopy(template, { visitorId: "visitor", now: new Date(now), newId: () => `new-${++counter}` });
};
// 10:00 in India on the 29th: that day's cut-off has passed, so the open show is the 30th.
const afterCutoff = plan("2026-12-29T04:30:00Z");

describe("a visitor's copy of a demo group", () => {
  it("moves the newest show to the day before the open show", () => {
    expect(afterCutoff.episodes.map((e) => e.show_date)).toEqual(["2026-12-27", "2026-12-28", "2026-12-29"]);
  });
  it("puts the waiting notes in the open show", () => {
    const waiting = afterCutoff.notes.filter((n) => n.show_date === "2026-12-30");
    expect(waiting.map((n) => n.copied_from)).toEqual(["n4", "n5"]);
  });
  it("uses today's show as the open one before the cut-off", () => {
    // 04:00 in India on the 29th.
    const early = plan("2026-12-28T22:30:00Z");
    expect(early.episodes.map((e) => e.show_date)).toEqual(["2026-12-26", "2026-12-27", "2026-12-28"]);
    expect(early.prompts.map((p) => p.show_date)).toEqual(["2026-12-28", "2026-12-29"]);
  });
  it("leaves out notes that never became usable", () => {
    expect(afterCutoff.notes.some((n) => n.copied_from === "bad")).toBe(false);
  });
  it("keeps the audio and points every copied row at its original", () => {
    const n1 = afterCutoff.notes.find((n) => n.copied_from === "n1")!;
    expect(n1.audio_path).toBe("notes/n1.mp3");
    expect(n1.clip_path).toBe("clips/n1.mp3");
    expect(n1.id).not.toBe("n1");
    expect(n1.group_id).toBe(afterCutoff.group.id);
    expect(afterCutoff.episodes.map((e) => e.copied_from)).toEqual(["e1", "e2", "e3"]);
  });
  it("rewrites ids inside the copy: replies, headlines and manifests", () => {
    const id = (original: string) => afterCutoff.notes.find((n) => n.copied_from === original)!.id;
    expect(afterCutoff.notes.find((n) => n.copied_from === "n3")!.reply_to_note_id).toBe(id("n2"));
    const e3 = afterCutoff.episodes.find((e) => e.copied_from === "e3")!;
    expect(e3.headline_note_id).toBe(id("n3"));
    const hindi = afterCutoff.variants.find((v) => v.episode_id === e3.id && v.language === "hi-IN")!;
    const manifest = hindi.manifest as { episode_id: string; segments: { type: string; note_id?: string; audio: string }[] };
    expect(manifest.episode_id).toBe(e3.id);
    expect(manifest.segments[1]).toMatchObject({ note_id: id("n3"), audio: "clips/n3.mp3" });
    expect(manifest.segments[0]!.audio).toBe("tts/a.mp3");
    expect(hindi.mp3_path).toBeNull();
  });
  it("makes the visitor the owner of a group that is theirs alone", () => {
    expect(afterCutoff.group).toMatchObject({ created_by: "visitor", demo_source: "tpl", give_to_get: false, name: "The Rao family" });
    expect(afterCutoff.memberships.map((m) => [m.user_id, m.role])).toEqual([
      ["visitor", "owner"], ["asha", "member"], ["ravi", "member"],
    ]);
    // Rows written in one insert must all name the same columns.
    const columns = afterCutoff.memberships.map((m) => Object.keys(m).sort().join());
    expect(new Set(columns).size).toBe(1);
    // The host never says the visitor was missed.
    expect(afterCutoff.memberships[0]!.missed_mention_paused).toBe(true);
  });
  it("orders the shows oldest to newest, all in the past, and after everyone joined", () => {
    const built = afterCutoff.episodes.map((e) => Date.parse(String(e.created_at)));
    expect([...built].sort((a, b) => a - b)).toEqual(built);
    expect(built.at(-1)!).toBeLessThan(Date.parse("2026-12-29T04:30:00Z"));
    const joined = Date.parse(String(afterCutoff.memberships[0]!.joined_at));
    expect(joined).toBeLessThan(built[0]!);
  });
  it("does not let a copied show be remade or posted anywhere", () => {
    for (const e of afterCutoff.episodes) {
      expect(e.build_count).toBe(MAX_BUILDS_PER_SHOW);
      expect(e.summary_posted_at).toBeNull();
    }
  });
});
