export type Schedule = { cutoff_time: string; time_zone: string };

/** Date (YYYY-MM-DD) and minutes since midnight in a time zone. */
export function localNow(now: Date, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function cutoffMinutes(cutoff: string): number {
  const [h, m] = cutoff.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/**
 * The show a note sent right now is scheduled for. A show is named after
 * the date of its cut-off: before today's cut-off that is today, after it,
 * tomorrow.
 */
export function scheduledShowDate(group: Schedule, now = new Date()): string {
  const local = localNow(now, group.time_zone);
  return local.minutes < cutoffMinutes(group.cutoff_time) ? local.date : addDays(local.date, 1);
}

/**
 * The show that is still collecting notes. Normally the scheduled one, but
 * if the owner already closed that show early, notes go to the one after.
 */
export function openShowDate(group: Schedule, closedDates: string[], now = new Date()): string {
  let date = scheduledShowDate(group, now);
  while (closedDates.includes(date)) date = addDays(date, 1);
  return date;
}

/** True once a show's cut-off moment has passed. */
export function isDue(group: Schedule, showDate: string, now = new Date()): boolean {
  const local = localNow(now, group.time_zone);
  if (local.date > showDate) return true;
  return local.date === showDate && local.minutes >= cutoffMinutes(group.cutoff_time);
}
