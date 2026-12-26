import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ffmpegPath from "ffmpeg-static";

export const MAX_NOTE_SECONDS = 30;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export class AudioError extends Error {}

function run(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new AudioError("ffmpeg binary not found"));
    const child = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => reject(new AudioError(err.message)));
    child.on("close", (code) =>
      code === 0
        ? resolve(stderr)
        : reject(new AudioError(`ffmpeg exited with code ${code}`)),
    );
  });
}

/** Last "time=HH:MM:SS.xx" ffmpeg printed, which is the output duration. */
function parseDuration(stderr: string): number {
  const matches = [...stderr.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  const last = matches.at(-1);
  if (!last) throw new AudioError("could not read the audio duration");
  return Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]);
}

/**
 * Converts any browser recording (WebM, MP4, Ogg) to mono MP3, optionally
 * cutting it to a span. One format means every phone can play every clip.
 */
export async function toMp3(
  input: Uint8Array,
  span?: { start: number; end: number },
): Promise<{ mp3: Buffer; durationSec: number }> {
  if (input.byteLength > MAX_UPLOAD_BYTES) {
    throw new AudioError("recording is too large");
  }
  const dir = await mkdtemp(join(tmpdir(), "tayori-"));
  try {
    const inPath = join(dir, "in");
    const outPath = join(dir, "out.mp3");
    await writeFile(inPath, input);
    // The span is given BEFORE -i, so ffmpeg seeks first and the clip's own
    // clock starts at zero. The fade times below are on that clock. (Given
    // after -i, filters see the original clock and the fade-out silences
    // everything past its start time. That shipped once: see decision D20.)
    const length = span ? span.end - span.start : 0;
    const seek = span
      ? ["-ss", span.start.toFixed(2), "-t", length.toFixed(2)]
      : // A little over the limit is tolerated; far over is refused below.
        ["-t", String(MAX_NOTE_SECONDS + 5)];
    const fade = span
      ? ["-af", `afade=t=in:d=0.08,afade=t=out:st=${Math.max(0, length - 0.25).toFixed(2)}:d=0.25`]
      : [];
    const stderr = await run([
      "-hide_banner", "-nostdin", "-y",
      ...seek,
      "-i", inPath,
      ...fade,
      "-vn", "-ac", "1", "-ar", "44100", "-b:a", "64k",
      outPath,
    ]);
    const durationSec = parseDuration(stderr);
    if (!span && durationSec > MAX_NOTE_SECONDS + 1) {
      throw new AudioError("recording is longer than 30 seconds");
    }
    return { mp3: await readFile(outPath), durationSec };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Average loudness in dB. Speech is around -20 to -30; silence is below -60. */
export async function meanVolumeDb(input: Uint8Array): Promise<number> {
  const dir = await mkdtemp(join(tmpdir(), "tayori-"));
  try {
    const inPath = join(dir, "in");
    await writeFile(inPath, input);
    const stderr = await run([
      "-hide_banner", "-nostdin", "-i", inPath, "-af", "volumedetect", "-f", "null", "-",
    ]);
    const match = stderr.match(/mean_volume:\s*(-?[\d.]+) dB/);
    if (!match) throw new AudioError("could not measure the audio level");
    return Number(match[1]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Joins several audio files into one MP3, in order. */
export async function concatMp3(parts: Uint8Array[]): Promise<Buffer> {
  if (parts.length === 0) throw new AudioError("nothing to join");
  const dir = await mkdtemp(join(tmpdir(), "tayori-"));
  try {
    const inputs: string[] = [];
    for (const [i, part] of parts.entries()) {
      const path = join(dir, `part-${i}.mp3`);
      await writeFile(path, part);
      inputs.push("-i", path);
    }
    const outPath = join(dir, "show.mp3");
    // The parts differ in sample rate (host speech and member clips), so
    // they are decoded and re-encoded rather than copied end to end.
    const graph = `${parts.map((_, i) => `[${i}:a]`).join("")}concat=n=${parts.length}:v=0:a=1[out]`;
    await run([
      "-hide_banner", "-nostdin", "-y",
      ...inputs,
      "-filter_complex", graph, "-map", "[out]",
      "-ac", "1", "-ar", "44100", "-b:a", "96k",
      outPath,
    ]);
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** A quiet tone, used as stand-in host speech in mock mode. */
export async function tone(seconds: number): Promise<Uint8Array> {
  const dir = await mkdtemp(join(tmpdir(), "tayori-"));
  try {
    const outPath = join(dir, "tone.mp3");
    await run([
      "-hide_banner", "-nostdin", "-y",
      "-f", "lavfi", "-i", `sine=frequency=330:duration=${seconds.toFixed(2)}`,
      "-af", "volume=0.2", "-ac", "1", "-ar", "44100", "-b:a", "64k",
      outPath,
    ]);
    return new Uint8Array(await readFile(outPath));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function ffmpegVersion(): Promise<string> {
  if (!ffmpegPath) throw new AudioError("ffmpeg binary not found");
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath as string, ["-version"]);
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.on("error", (err) => reject(new AudioError(err.message)));
    child.on("close", () => resolve(out.split("\n")[0] ?? ""));
  });
}
