import type { Lang } from "@/lib/languages";

/** Where a call came from, e.g. "note:<id>:stt". Stored in usage_log.ref. */
export type Ctx = { ref: string };

export type Word = { text: string; start: number | null; end: number | null };

export type Transcript = {
  text: string;
  /** What Saaras detected, or null when it could not tell. */
  language: string | null;
  words: Word[];
};

export type TranscribeOptions = {
  /** The member's speak-in language. "unknown" asks Saaras to detect it. */
  language: Lang | "unknown";
  /** Length of the audio, used to work out the cost (billed per second). */
  durationSec: number;
  filename?: string;
};

export type Api = "stt" | "chat" | "prism" | "tts" | "translate";

export type UsageRow = {
  api: Api;
  model: string;
  units: number;
  unit: string;
  cost_inr: number;
  ref: string;
};
