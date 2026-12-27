import { STALE_BUILD_MS } from "@/lib/limits";
import { addDays, isDue, type Schedule } from "./dates";

export type DueInput = {
  groups: (Schedule & { id: string })[];
  /** One entry per (group, show) that has at least one usable note. */
  shows: { group_id: string; show_date: string }[];
  episodes: { group_id: string; show_date: string; status: string; build_count: number; updated_at?: string }[];
};

export const MAX_SHOWS_PER_RUN = 3;
/** A failed or dead scheduled build is tried once more, then left for the owner. */
const MAX_SCHEDULED_ATTEMPTS = 2;

/**
 * Which shows the schedule should build now: their cut-off has passed, they
 * have notes, and they have not been built (or failed once, or died while
 * building). Oldest first, capped so one run fits inside one function call.
 */
export function dueShows(input: DueInput, now = new Date()): { groupId: string; showDate: string }[] {
  const groups = new Map(input.groups.map((g) => [g.id, g]));
  const built = new Map(input.episodes.map((e) => [`${e.group_id}|${e.show_date}`, e]));
  return input.shows
    .filter((show) => {
      const group = groups.get(show.group_id);
      if (!group || !isDue(group, show.show_date, now)) return false;
      const episode = built.get(`${show.group_id}|${show.show_date}`);
      if (!episode) return true;
      if (episode.build_count >= MAX_SCHEDULED_ATTEMPTS) return false;
      if (episode.status === "failed") return true;
      // A build whose function was killed never marks itself failed.
      return (
        episode.status === "building" &&
        !!episode.updated_at &&
        now.getTime() - new Date(episode.updated_at).getTime() >= STALE_BUILD_MS
      );
    })
    .sort((a, b) => a.show_date.localeCompare(b.show_date))
    .slice(0, MAX_SHOWS_PER_RUN)
    .map((s) => ({ groupId: s.group_id, showDate: s.show_date }));
}

/** How far back the schedule looks for shows it missed. */
export function lookbackStart(now = new Date()): string {
  return addDays(now.toISOString().slice(0, 10), -3);
}
