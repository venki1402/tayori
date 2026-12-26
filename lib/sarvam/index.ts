// The only door to Sarvam. Nothing outside lib/sarvam/ calls api.sarvam.ai.
// decide (Prism) is added in the phase that first needs it.
export { transcribe } from "./stt";
export { chat } from "./chat";
export { speak, TTS_MAX_CHARS } from "./tts";
export { translate, TRANSLATE_MAX_CHARS } from "./translate";
export { isMock } from "./mode";
export { CapReachedError, CreditsExhaustedError, SarvamError } from "./errors";
export type { ChatOptions } from "./chat";
export type { SpeakOptions, Spoken } from "./tts";
export type { Ctx, Transcript, TranscribeOptions, Word } from "./types";
