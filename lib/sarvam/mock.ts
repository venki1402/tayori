import type { Transcript } from "./types";

/** Fixture returned by transcribe() when SARVAM_MOCK is not "0". */
export const MOCK_TRANSCRIPT: Transcript = {
  text: "आज मैंने पहली बार खुद से डोसा बनाया।",
  language: "hi-IN",
  words: [
    { text: "आज", start: 0.2, end: 0.5 },
    { text: "मैंने", start: 0.5, end: 0.9 },
    { text: "पहली", start: 0.9, end: 1.3 },
    { text: "बार", start: 1.3, end: 1.6 },
    { text: "खुद", start: 1.6, end: 1.9 },
    { text: "से", start: 1.9, end: 2.1 },
    { text: "डोसा", start: 2.1, end: 2.6 },
    { text: "बनाया।", start: 2.6, end: 3.2 },
  ],
};
