export type Candidate = { id: string; userId: string; score: number | null; createdAt: string };

export const MAX_CLIPS_PER_SHOW = 8;
const UNSCORED = 50;

/**
 * Which notes air, and in what order. Best first, so the first one is the
 * headline. Everyone who posted keeps at least one note; the remaining
 * places go to the highest scores. Ties keep the order the notes arrived in.
 */
export function selectNotes<T extends Candidate>(notes: T[], max = MAX_CLIPS_PER_SHOW): T[] {
  const ranked = [...notes].sort(
    (a, b) => (b.score ?? UNSCORED) - (a.score ?? UNSCORED) || a.createdAt.localeCompare(b.createdAt),
  );
  const chosen = new Set<T>();
  const seen = new Set<string>();
  for (const note of ranked) {
    if (chosen.size >= max) break;
    if (!seen.has(note.userId)) {
      seen.add(note.userId);
      chosen.add(note);
    }
  }
  for (const note of ranked) {
    if (chosen.size >= max) break;
    chosen.add(note);
  }
  return ranked.filter((note) => chosen.has(note));
}
