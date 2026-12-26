import { AudioError, MAX_UPLOAD_BYTES, ffmpegVersion, toMp3 } from "@/lib/audio/ffmpeg";
import { requirePasscode } from "@/lib/guard";

export const maxDuration = 60;

/** Health check: proves the ffmpeg binary runs in this deployment. */
export async function GET() {
  try {
    return Response.json({ ffmpeg: await ffmpegVersion() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}

/** Takes a browser recording, returns it as MP3. Spends no Sarvam credits. */
export async function POST(request: Request) {
  const denied = requirePasscode(request);
  if (denied) return denied;

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 4096) {
    return Response.json({ error: "Recording is too large" }, { status: 413 });
  }
  const form = await request.formData();
  const file = form.get("audio");
  if (!(file instanceof Blob) || file.size === 0) {
    return Response.json({ error: "No audio received" }, { status: 400 });
  }
  try {
    const { mp3, durationSec } = await toMp3(new Uint8Array(await file.arrayBuffer()));
    return new Response(new Uint8Array(mp3), {
      headers: {
        "content-type": "audio/mpeg",
        "x-duration-seconds": durationSec.toFixed(2),
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof AudioError) {
      return Response.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
