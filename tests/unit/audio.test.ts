import { describe, expect, it } from "vitest";
import { concatMp3, meanVolumeDb, toMp3, tone } from "@/lib/audio/ffmpeg";

// Runs the real ffmpeg binary on a generated tone. No network.
describe("toMp3", () => {
  it("converts a whole recording and reports its length", async () => {
    const result = await toMp3(await tone(6));
    expect(result.durationSec).toBeGreaterThan(5.8);
    expect(result.durationSec).toBeLessThan(6.3);
    expect(await meanVolumeDb(new Uint8Array(result.mp3))).toBeGreaterThan(-40);
  });

  // The bug this guards: a clip cut from late in a note came out silent,
  // because the fade-out was timed on the note's clock instead of the clip's.
  it.each([
    [0, 5],
    [5.56, 10.72],
    [14, 26],
  ])("cuts an audible clip from %s s to %s s", async (start, end) => {
    const clip = await toMp3(await tone(28), { start, end });
    expect(clip.durationSec).toBeGreaterThan(end - start - 0.2);
    expect(clip.durationSec).toBeLessThan(end - start + 0.2);
    expect(await meanVolumeDb(new Uint8Array(clip.mp3))).toBeGreaterThan(-40);
  });
});

describe("concatMp3", () => {
  it("joins parts end to end into one audible file", async () => {
    const joined = await concatMp3([await tone(2), await tone(3), await tone(1)]);
    const again = await toMp3(new Uint8Array(joined));
    expect(again.durationSec).toBeGreaterThan(5.7);
    expect(again.durationSec).toBeLessThan(6.5);
    expect(await meanVolumeDb(new Uint8Array(joined))).toBeGreaterThan(-40);
  });
});
