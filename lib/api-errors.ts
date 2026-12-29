import { AudioError } from "@/lib/audio/ffmpeg";
import { CapReachedError, CreditsExhaustedError, SarvamError } from "@/lib/sarvam";

/**
 * Why something failed, as a short code. The browser turns the code into a
 * sentence in the member's own language; the English text is the fallback.
 */
export function failureCode(err: unknown): string {
  if (err instanceof AudioError) {
    if (err.message.includes("longer")) return "too_long";
    if (err.message.includes("large")) return "too_large";
    if (err.message.includes("no speech")) return "no_speech";
    return "audio_bad";
  }
  if (err instanceof CapReachedError) return "cap_reached";
  if (err instanceof CreditsExhaustedError) return "credits_out";
  if (err instanceof SarvamError) return "sarvam_down";
  return "unknown";
}

const TEXT: Record<string, [string, number]> = {
  too_long: ["The recording is longer than 30 seconds.", 400],
  too_large: ["The recording is too large.", 400],
  no_speech: ["We could not hear any words. Try again, closer to the phone.", 400],
  audio_bad: ["That recording could not be used. Try again.", 400],
  cap_reached: ["Paused: today's spending cap is reached. Try again tomorrow.", 503],
  credits_out: ["Paused: Sarvam credits have run out.", 503],
  sarvam_down: ["Sarvam did not answer. Try again.", 502],
  unknown: ["Something went wrong. Try again.", 500],
};

/** Turns a pipeline error into a response a person can read. */
export function errorResponse(err: unknown): Response {
  const code = failureCode(err);
  if (code === "sarvam_down" || code === "unknown") {
    // Messages here never contain transcripts or audio links.
    console.error(err instanceof Error ? err.message : "unknown error");
  }
  const [error, status] = TEXT[code]!;
  return Response.json({ error, code }, { status });
}
