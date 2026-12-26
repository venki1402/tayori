"use client";

import { Recorder, type SendResult } from "@/components/recorder";

/** Phone test: record, convert on the server, play the converted file back. */
export function AudioCheck() {
  async function send(blob: Blob, passcode: string): Promise<SendResult> {
    const form = new FormData();
    form.append("audio", blob);
    const res = await fetch("/api/convert", {
      method: "POST",
      body: form,
      headers: { "x-demo-passcode": passcode },
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `Request failed (${res.status})`);
    }
    const mp3 = await res.blob();
    return {
      audioUrl: URL.createObjectURL(mp3),
      lines: [
        "Converted on the server. Press play above.",
        `Recorded as ${blob.type || "unknown"}, ${Math.round(blob.size / 1024)} KB`,
        `Came back as MP3, ${res.headers.get("x-duration-seconds")} s, ${Math.round(mp3.size / 1024)} KB`,
      ],
    };
  }
  return <Recorder send={send} />;
}
