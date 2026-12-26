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
    const cut = span
      ? ["-ss", String(span.start), "-to", String(span.end)]
      : // A little over the limit is tolerated; far over is refused below.
        ["-t", String(MAX_NOTE_SECONDS + 5)];
    // A cut clip fades in and out so it does not start or stop with a click.
    const length = span ? span.end - span.start : 0;
    const fade = span
      ? ["-af", `afade=t=in:d=0.08,afade=t=out:st=${Math.max(0, length - 0.25).toFixed(2)}:d=0.25`]
      : [];
    const stderr = await run([
      "-hide_banner", "-nostdin", "-y",
      "-i", inPath,
      ...cut,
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
