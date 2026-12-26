import type { Word } from "@/lib/sarvam";

/**
 * The words that are heard in a clip, as text. Falls back to the whole
 * transcript when the words carry no timestamps.
 */
export function clipText(
  transcript: string,
  words: Word[] | null,
  clipStart: number | null,
  clipEnd: number | null,
  maxChars: number,
): string {
  let text = transcript;
  if (words && clipStart !== null && clipEnd !== null) {
    const inside = words.filter(
      (w) => w.start !== null && w.end !== null && w.start >= clipStart - 0.25 && w.end <= clipEnd + 0.25,
    );
    if (inside.length > 0) text = inside.map((w) => w.text).join(" ");
  }
  text = text.trim();
  if (text.length <= maxChars) return text;
  // Cut at a word boundary rather than mid-word.
  const cut = text.slice(0, maxChars);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).trim();
}
