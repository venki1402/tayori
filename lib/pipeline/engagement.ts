// The rules signed off in the phase 4 plan, as pure functions. Each row of
// those tables has a test in tests/unit/engagement.test.ts.

export const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 100];
export const MAX_MISSED_NAMES = 2;
const NEW_MEMBER_GRACE_MS = 24 * 60 * 60 * 1000;

/** A show extends the streak when at least half the members sent a note. */
export function nextStreak(input: {
  contributors: number;
  members: number;
  /** The streak of the show dated the day before, or null if there was none. */
  previous: number | null;
}): number {
  const needed = Math.max(1, Math.ceil(input.members / 2));
  if (input.contributors < needed) return 0;
  return (input.previous ?? 0) + 1;
}

export const isMilestone = (streak: number) => STREAK_MILESTONES.includes(streak);

/**
 * Give-to-get: may this member hear this show? Someone who joined after the
 * show was built is locked like anyone else until they send a note. They
 * used to be let in, but every member holds the invite link, so a locked
 * member could join again as a new person and listen (decision D30).
 */
export function isUnlocked(input: {
  giveToGet: boolean;
  /** They sent a note for this show or any later one. Withheld notes count. */
  gaveSince: boolean;
}): boolean {
  if (!input.giveToGet) return true;
  return input.gaveSince;
}

/** How many shows before the latest one a member can go back to. */
export const EARLIER_SHOWS = 7;

export const isShowDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/**
 * The show a request is about, out of the shows this member can see
 * (newest first, already cut to the latest plus EARLIER_SHOWS). No date
 * means the latest. A date that is not in the list has no show, whatever
 * the reason: never built, too old, or from before the member joined.
 * Whether it is the latest is decided by where it sits in the list, so
 * asking for the latest show by its date cannot skip give-to-get.
 */
export function pickShow<T extends { date: string }>(
  shows: T[],
  date?: string,
): { show: T; latest: boolean } | null {
  const index = date === undefined ? 0 : shows.findIndex((s) => s.date === date);
  const show = shows[index];
  return show ? { show, latest: index === 0 } : null;
}

/**
 * May this member play this show? Give-to-get guards only the latest show;
 * an earlier one is open to every member who can see it.
 */
export function canPlay(input: Parameters<typeof isUnlocked>[0] & { latest: boolean }): boolean {
  return input.latest ? isUnlocked(input) : true;
}

/** Who the host may say was missed: at most two, never anyone who opted out. */
export function missedMembers(
  members: { id: string; name: string; paused: boolean; joinedAt: string }[],
  contributorIds: string[],
  now = new Date(),
): string[] {
  const gave = new Set(contributorIds);
  return members
    .filter(
      (m) =>
        !gave.has(m.id) &&
        !m.paused &&
        now.getTime() - new Date(m.joinedAt).getTime() >= NEW_MEMBER_GRACE_MS,
    )
    .slice(0, MAX_MISSED_NAMES)
    .map((m) => m.name);
}
