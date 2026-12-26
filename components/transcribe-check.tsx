"use client";

import { useState } from "react";
import { Recorder, type SendResult } from "@/components/recorder";
import { LANGUAGES, type Lang } from "@/lib/languages";

type Reply = {
  error?: string;
  transcript?: string;
  language?: string | null;
  wordCount?: number;
  timedWords?: number;
  durationSec?: number;
  audioUrl?: string | null;
  mock?: boolean;
};

/** Phase 0 page: record, send, see the transcript and hear the stored MP3. */
export function TranscribeCheck() {
  const [language, setLanguage] = useState<Lang>("hi-IN");

  async function send(blob: Blob, passcode: string): Promise<SendResult> {
    const form = new FormData();
    form.append("audio", blob);
    form.append("language", language);
    const res = await fetch("/api/transcribe", {
      method: "POST",
      body: form,
      headers: { "x-demo-passcode": passcode },
    });
    const body = (await res.json().catch(() => ({}))) as Reply;
    if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
    return {
      audioUrl: body.audioUrl ?? undefined,
      lines: [
        body.mock ? "Mock mode: this transcript is a fixture." : "Transcribed by Saaras.",
        body.transcript ?? "",
        `Language ${body.language ?? "not detected"}, ${body.durationSec?.toFixed(1)} s, ${body.timedWords} of ${body.wordCount} words timed`,
        `Your phone recorded ${blob.type || "an unknown format"}; the player above is the converted MP3.`,
      ],
    };
  }

  return (
    <div className="flex flex-col gap-6">
      <label className="flex flex-col gap-2">
        <span>I will speak in</span>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value as Lang)}
          className="h-12 rounded-base border-2 border-border bg-secondary-background px-3 text-lg"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <Recorder send={send} />
    </div>
  );
}
