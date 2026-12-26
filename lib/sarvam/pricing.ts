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
