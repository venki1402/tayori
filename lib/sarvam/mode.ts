/** Mock is the default. Only SARVAM_MOCK=0 makes real, paid calls. */
export function isMock(): boolean {
  return process.env.SARVAM_MOCK !== "0";
}
