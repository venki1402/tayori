import { describe, expect, it } from "vitest";
import { isMilestone, isUnlocked, missedMembers, nextStreak } from "@/lib/pipeline/engagement";

describe("group streak", () => {
  it("grows when at least half the members sent a note", () => {
    expect(nextStreak({ contributors: 3, members: 5, previous: 4 })).toBe(5);
    expect(nextStreak({ contributors: 1, members: 2, previous: 0 })).toBe(1);
    expect(nextStreak({ contributors: 2, members: 3, previous: 6 })).toBe(7);
  });
  it("resets when fewer than half did", () => {
    expect(nextStreak({ contributors: 2, members: 5, previous: 9 })).toBe(0);
    expect(nextStreak({ contributors: 1, members: 3, previous: 2 })).toBe(0);
  });
  it("starts again from 1 after a day with no show", () => {
    expect(nextStreak({ contributors: 2, members: 3, previous: null })).toBe(1);
  });
  it("never counts a show nobody contributed to", () => {
    expect(nextStreak({ contributors: 0, members: 0, previous: 3 })).toBe(0);
    expect(nextStreak({ contributors: 0, members: 1, previous: 3 })).toBe(0);
  });
  it("knows its milestones", () => {
    expect([1, 3, 5, 7, 14, 30].map(isMilestone)).toEqual([false, true, false, true, true, true]);
  });
});

describe("give-to-get", () => {
  const base = { giveToGet: true, joinedAt: "2026-12-20T00:00:00Z", builtAt: "2026-12-27T00:30:00Z" };
  it("unlocks for someone who sent a note for this show or since", () => {
    expect(isUnlocked({ ...base, gaveSince: true })).toBe(true);
  });
  it("stays locked for someone who has not", () => {
    expect(isUnlocked({ ...base, gaveSince: false })).toBe(false);
  });
  it("unlocks for someone who joined after the show was built", () => {
    expect(isUnlocked({ ...base, joinedAt: "2026-12-27T08:00:00Z", gaveSince: false })).toBe(true);
  });
  it("never locks when the group has it switched off", () => {
    expect(isUnlocked({ ...base, giveToGet: false, gaveSince: false })).toBe(true);
  });
});

describe("who we missed", () => {
  const now = new Date("2026-12-27T00:30:00Z");
  const member = (id: string, extra: Partial<{ paused: boolean; joinedAt: string }> = {}) => ({
    id, name: id.toUpperCase(), paused: false, joinedAt: "2026-12-01T00:00:00Z", ...extra,
  });
  it("names members who sent nothing", () => {
    expect(missedMembers([member("a"), member("b"), member("c")], ["a"], now)).toEqual(["B", "C"]);
  });
  it("names at most two", () => {
    expect(missedMembers(["a", "b", "c", "d"].map((id) => member(id)), [], now)).toHaveLength(2);
  });
  it("leaves out anyone who switched it off", () => {
    expect(missedMembers([member("a"), member("b", { paused: true })], [], now)).toEqual(["A"]);
  });
  it("leaves out someone who joined less than a day ago", () => {
    expect(missedMembers([member("a", { joinedAt: "2026-12-26T12:00:00Z" })], [], now)).toEqual([]);
  });
  it("says nothing when everyone sent a note, including a withheld one", () => {
    expect(missedMembers([member("a"), member("b")], ["a", "b"], now)).toEqual([]);
  });
});
