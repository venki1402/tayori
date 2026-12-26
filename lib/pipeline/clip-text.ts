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
    // A word belongs to the clip if its middle falls inside it. Testing the
    // edges with a tolerance pulled in the first word of the next sentence.
    const inside = words.filter((w) => {
      if (w.start === null || w.end === null) return false;
      const middle = (w.start + w.end) / 2;
      return middle >= clipStart && middle <= clipEnd;
    });
    if (inside.length > 0) text = inside.map((w) => w.text).join(" ");
  }
  text = text.trim();
  if (text.length <= maxChars) return text;
  // Cut at a word boundary rather than mid-word.
  const cut = text.slice(0, maxChars);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).trim();
}
