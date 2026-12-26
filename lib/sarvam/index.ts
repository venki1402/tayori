// The only door to Sarvam. Nothing outside lib/sarvam/ calls api.sarvam.ai.
// chat (105B), decide (Prism), speak (Bulbul) and translate (Mayura) are
// added in the phases that first need them.
export { transcribe } from "./stt";
export { isMock } from "./mode";
export { CapReachedError, CreditsExhaustedError, SarvamError } from "./errors";
export type { Ctx, Transcript, TranscribeOptions, Word } from "./types";
