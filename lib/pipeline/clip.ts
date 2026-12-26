import type { Word } from "@/lib/sarvam";

export const CLIP_MIN_SEC = 4;
export const CLIP_TARGET_SEC = 8;
export const CLIP_MAX_SEC = 12;
/** A note this short is aired whole. */
export const WHOLE_NOTE_SEC = 10;
const PAD_START_SEC = 0.15;
const PAD_END_SEC = 0.35;

export type Span = { start: number; end: number };

// Full stop, question mark, exclamation mark, and the danda used in Hindi
// and other Indian scripts. Saaras attaches punctuation to the word.
const SENTENCE_END = /[.?!।॥]["')\]]*$/;
const endsSentence = (w: Word | undefined) => !!w && SENTENCE_END.test(w.text.trim());

/**
 * Turns the model's choice of words into a span of audio to air.
 * Never trusts the choice: missing timestamps, a reversed range or a span of
 * the wrong length all fall back to something playable. The end is moved to
 * the end of a sentence where one is in reach, so clips do not stop mid-thought.
 */
export function pickSpan(
  words: Word[],
  firstWord: number,
  lastWord: number,
  durationSec: number,
): Span {
  const fallback: Span = { start: 0, end: Math.min(CLIP_TARGET_SEC, durationSec) };
  if (durationSec <= WHOLE_NOTE_SEC) return { start: 0, end: durationSec };

  const first = words[firstWord];
  if (!first || !words[lastWord] || lastWord < firstWord) return fallback;
  if (first.start === null || words[lastWord]!.end === null) return fallback;

  let start = Math.max(0, first.start - PAD_START_SEC);
  const endOf = (i: number) => {
    const end = words[i]?.end;
    return end === null || end === undefined ? null : end + PAD_END_SEC;
  };
  const fits = (i: number) => {
    const end = endOf(i);
    return end !== null && end - start <= CLIP_MAX_SEC;
  };

  let last = lastWord;
  if (fits(last)) {
    // Run on to the end of the sentence if that still fits.
    let probe = last;
    while (!endsSentence(words[probe]) && fits(probe + 1)) probe++;
    if (endsSentence(words[probe])) last = probe;
  } else {
    // Too long: come back to the latest sentence end that fits, if any.
    let probe = last;
    while (probe > firstWord && !(fits(probe) && endsSentence(words[probe]))) probe--;
    last = probe > firstWord ? probe : -1;
  }

  let end = last >= 0 ? endOf(last)! : start + CLIP_TARGET_SEC;
  end = Math.min(durationSec, end);
  if (end - start < CLIP_MIN_SEC) {
    end = Math.min(durationSec, start + CLIP_MIN_SEC + 2);
    if (end - start < CLIP_MIN_SEC) start = Math.max(0, end - (CLIP_MIN_SEC + 2));
  }
  return { start: round(start), end: round(end) };
}

const round = (n: number) => Math.round(n * 100) / 100;
