// Pay-as-you-go prices in rupees, read from
// https://docs.sarvam.ai/api/getting-started/pricing.md on 26 Dec 2026.
export const MODELS = {
  stt: "saaras:v4",
  chat: "sarvam-105b",
  prism: "sarvam-prism",
  tts: "bulbul:v4-flash",
  translate: "mayura:v1",
} as const;

const STT_INR_PER_MINUTE = 0.49;

/** Speech to text is billed per second of audio. */
export function sttCostInr(durationSec: number): number {
  return (Math.ceil(durationSec) / 60) * STT_INR_PER_MINUTE;
}

const CHAT_INR_PER_M_INPUT = 10;
const CHAT_INR_PER_M_OUTPUT = 25;
const TTS_INR_PER_1000_CHARS = 2;

/** Sarvam 105B. Reasoning tokens are part of completionTokens. */
export function chatCostInr(promptTokens: number, completionTokens: number): number {
  return (
    (promptTokens * CHAT_INR_PER_M_INPUT + completionTokens * CHAT_INR_PER_M_OUTPUT) / 1_000_000
  );
}

/** Bulbul v4 Flash is billed per character of input text. */
export function ttsCostInr(characters: number): number {
  return (characters / 1000) * TTS_INR_PER_1000_CHARS;
}

const TRANSLATE_INR_PER_1000_CHARS = 2;

/** Mayura is billed per character of input text. */
export function translateCostInr(characters: number): number {
  return (characters / 1000) * TRANSLATE_INR_PER_1000_CHARS;
}

const PRISM_INR_PER_M_INPUT = 4;

/** Prism charges for input tokens only. */
export function prismCostInr(inputTokens: number): number {
  return (inputTokens * PRISM_INR_PER_M_INPUT) / 1_000_000;
}
