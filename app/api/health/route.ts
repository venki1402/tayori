import { ffmpegVersion } from "@/lib/audio/ffmpeg";
import { isMock } from "@/lib/sarvam";

/** Proves the ffmpeg binary runs in this deployment and shows the mode. */
export async function GET() {
  try {
    return Response.json({ ffmpeg: await ffmpegVersion(), sarvamMock: isMock() });
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}
