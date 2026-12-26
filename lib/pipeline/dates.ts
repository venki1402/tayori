/** Today's date in India as YYYY-MM-DD. Phase 1 uses it as the show date. */
export function istDate(now = new Date()): string {
  return new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
