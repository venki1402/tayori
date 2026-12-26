// The only door to Sarvam. Nothing outside lib/sarvam/ calls api.sarvam.ai.
// decide (Prism) and translate (Mayura) are added in the phases that first
// need them.
export { transcribe } from "./stt";
export { chat } from "./chat";
export { speak, TTS_MAX_CHARS } from "./tts";
export { isMock } from "./mode";
export { CapReachedError, CreditsExhaustedError, SarvamError } from "./errors";
export type { ChatOptions } from "./chat";
export type { SpeakOptions, Spoken } from "./tts";
export type { Ctx, Transcript, TranscribeOptions, Word } from "./types";
