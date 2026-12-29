"use client";

import { useEffect, useRef, useState } from "react";
import { useLang } from "@/components/i18n";
import { Button } from "@/components/ui/button";
import { Notice, bigButton, panel } from "@/components/ui/field";
import type { Key } from "@/lib/i18n";

const MAX_SECONDS = 28; // Saaras refuses anything over 30, so stop early.
const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"];

type Phase = "idle" | "recording" | "recorded" | "sending" | "done";
export type SendResult = { audioUrl?: string; lines: string[] };

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

/** Which instructions to show when the microphone is blocked. */
function micHelp(): Key {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua)) return "mic.ios";
  if (/Android/.test(ua)) return "mic.android";
  return "mic.desktop";
}

export function Recorder({
  send,
  label,
  quiet,
}: {
  /** True when another button on the screen is the main action. */
  quiet?: boolean;
  send: (blob: Blob) => Promise<SendResult>;
  /** What the start button says. Defaults to "Record". */
  label?: string;
}) {
  const { t, problem } = useLang();
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [result, setResult] = useState<SendResult | null>(null);

  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const blob = useRef<Blob | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearInterval(timer.current);
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function stop() {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  async function start() {
    setError(null);
    setResult(null);
    if (localUrl) URL.revokeObjectURL(localUrl);
    setLocalUrl(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(t("rec.unsupported"));
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(t(micHelp()));
      return;
    }
    const mimeType = pickMime();
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    chunks.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.current.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      blob.current = new Blob(chunks.current, { type: rec.mimeType });
      setLocalUrl(URL.createObjectURL(blob.current));
      setPhase("recorded");
    };
    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setPhase("recording");
    const startedAt = Date.now();
    timer.current = setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setSeconds(Math.floor(elapsed));
      if (elapsed >= MAX_SECONDS) stop();
    }, 200);
  }

  async function submit() {
    if (!blob.current) return;
    setError(null);
    setPhase("sending");
    try {
      setResult(await send(blob.current));
      setPhase("done");
    } catch (err) {
      setError(problem(err));
      setPhase("recorded");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {phase === "idle" || phase === "done" ? (
        <Button variant={quiet ? "neutral" : "default"} className={bigButton} onClick={start}>
          {phase === "done" ? t("rec.another") : (label ?? t("rec.record"))}
        </Button>
      ) : null}

      {phase === "recording" ? (
        <>
          <p className="text-center text-5xl font-heading tabular-nums" aria-live="polite">
            {seconds} <span className="text-lg font-base">{t("rec.of", { max: MAX_SECONDS })}</span>
          </p>
          <Button className={bigButton} onClick={stop}>
            {t("rec.stop")}
          </Button>
        </>
      ) : null}

      {phase === "recorded" || phase === "sending" ? (
        <>
          {localUrl ? (
            <div>
              <p className="mb-2">{t("rec.yours")}</p>
              <audio controls src={localUrl} className="w-full" />
            </div>
          ) : null}
          <Button className={bigButton} onClick={submit} disabled={phase === "sending"}>
            {phase === "sending" ? t("rec.sending") : t("rec.send")}
          </Button>
          <Button variant="neutral" className="h-12 w-full text-lg" onClick={start} disabled={phase === "sending"}>
            {t("rec.again")}
          </Button>
        </>
      ) : null}

      {error ? <Notice>{error}</Notice> : null}

      {result ? (
        <div className={`${panel} p-4`}>
          {result.audioUrl ? <audio controls src={result.audioUrl} className="mb-3 w-full" /> : null}
          {result.lines.map((line) => (
            <p key={line} className="break-words">
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
