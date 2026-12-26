import type { Word } from "@/lib/sarvam";

export const CLIP_MIN_SEC = 4;
export const CLIP_TARGET_SEC = 8;
export const CLIP_MAX_SEC = 9;
const PAD_SEC = 0.15;

export type Span = { start: number; end: number };

/**
 * Turns the model's choice of words into a span of audio to air.
 * Never trusts the choice: missing timestamps, a reversed range or a span of
 * the wrong length all fall back to something playable.
 */
export function pickSpan(
  words: Word[],
  firstWord: number,
  lastWord: number,
  durationSec: number,
): Span {
  const fallback: Span = { start: 0, end: Math.min(CLIP_TARGET_SEC, durationSec) };
  if (durationSec <= CLIP_MAX_SEC) return { start: 0, end: durationSec };

  const first = words[firstWord];
  const last = words[lastWord];
  if (!first || !last || lastWord < firstWord) return fallback;
  if (first.start === null || last.end === null) return fallback;

  let start = Math.max(0, first.start - PAD_SEC);
  let end = Math.min(durationSec, last.end + PAD_SEC);
  if (end - start > CLIP_MAX_SEC) end = start + CLIP_TARGET_SEC;
  if (end - start < CLIP_MIN_SEC) {
    end = Math.min(durationSec, start + CLIP_MIN_SEC + 2);
    if (end - start < CLIP_MIN_SEC) start = Math.max(0, end - (CLIP_MIN_SEC + 2));
  }
  return { start: round(start), end: round(end) };
}

const round = (n: number) => Math.round(n * 100) / 100;
