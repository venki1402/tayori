import { AudioError } from "@/lib/audio/ffmpeg";
import { NotFoundError } from "@/lib/pipeline/note";
import { CapReachedError, CreditsExhaustedError, SarvamError } from "@/lib/sarvam";

/** Turns a pipeline error into a response a person can read. */
export function errorResponse(err: unknown): Response {
  if (err instanceof AudioError) {
    return Response.json({ error: err.message }, { status: 400 });
  }
  if (err instanceof NotFoundError) {
    return Response.json({ error: err.message }, { status: 404 });
  }
  if (err instanceof CapReachedError) {
    return Response.json(
      { error: "Paused: today's spending cap is reached. Try again tomorrow." },
      { status: 503 },
    );
  }
  if (err instanceof CreditsExhaustedError) {
    return Response.json({ error: "Paused: Sarvam credits have run out." }, { status: 503 });
  }
  // Messages here never contain transcripts or audio links.
  console.error(err instanceof Error ? err.message : "unknown error");
  if (err instanceof SarvamError) {
    return Response.json({ error: "Sarvam did not answer. Try again." }, { status: 502 });
  }
  return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
}
