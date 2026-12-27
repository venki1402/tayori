import { describe, expect, it } from "vitest";
import { canPlay, isMilestone, isShowDate, isUnlocked, missedMembers, nextStreak, pickShow } from "@/lib/pipeline/engagement";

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

describe("earlier shows", () => {
  const base = { giveToGet: true, joinedAt: "2026-12-20T00:00:00Z", builtAt: "2026-12-27T00:30:00Z" };
  const shows = [{ date: "2026-12-27" }, { date: "2026-12-26" }, { date: "2026-12-24" }];

  it("locks the latest show for someone who gave nothing", () => {
    expect(canPlay({ ...base, latest: true, gaveSince: false })).toBe(false);
  });
  it("opens the latest show for someone who gave for it or since", () => {
    expect(canPlay({ ...base, latest: true, gaveSince: true })).toBe(true);
  });
  it("opens the latest show for someone who joined after it was built", () => {
    expect(canPlay({ ...base, latest: true, joinedAt: "2026-12-27T08:00:00Z", gaveSince: false })).toBe(true);
  });
  it("opens an earlier show whether or not the member gave", () => {
    expect(canPlay({ ...base, latest: false, gaveSince: false })).toBe(true);
  });
  it("opens everything when the group has give-to-get switched off", () => {
    expect(canPlay({ ...base, giveToGet: false, latest: true, gaveSince: false })).toBe(true);
    expect(canPlay({ ...base, giveToGet: false, latest: false, gaveSince: false })).toBe(true);
  });

  it("picks the latest show when no date is given", () => {
    expect(pickShow(shows)).toEqual({ show: shows[0], latest: true });
  });
  it("still treats the latest show as the latest when asked for by date", () => {
    expect(pickShow(shows, "2026-12-27")).toEqual({ show: shows[0], latest: true });
  });
  it("picks an earlier show by date", () => {
    expect(pickShow(shows, "2026-12-24")).toEqual({ show: shows[2], latest: false });
  });
  it("has no show for a date that is not in the member's list", () => {
    expect(pickShow(shows, "2026-12-25")).toBeNull();
    expect(pickShow([], "2026-12-27")).toBeNull();
    expect(pickShow([])).toBeNull();
  });
  it("accepts only real dates", () => {
    expect(["2026-12-27", "2026-13-45", "27-12-2026", "", "latest", null].map(isShowDate)).toEqual([
      true, false, false, false, false, false,
    ]);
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
