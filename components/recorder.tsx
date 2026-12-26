"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

const MAX_SECONDS = 28; // Saaras refuses anything over 30, so stop early.
const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"];

type Phase = "idle" | "recording" | "recorded" | "sending" | "done";
export type SendResult = { audioUrl?: string; lines: string[] };

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export function Recorder({
  send,
}: {
  send: (blob: Blob, passcode: string) => Promise<SendResult>;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [result, setResult] = useState<SendResult | null>(null);
  const [passcode, setPasscode] = useState("");

  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const blob = useRef<Blob | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after mount; localStorage is not available on the server
    setPasscode(localStorage.getItem("tayori-passcode") ?? "");
    return () => {
      if (timer.current) clearInterval(timer.current);
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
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
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError(
        "Tayori cannot use the microphone. Open your browser's site settings, allow the microphone for this site, then reload.",
      );
      return;
    }
    const mimeType = pickMime();
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    chunks.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.current.push(e.data);
    };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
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
    localStorage.setItem("tayori-passcode", passcode);
    try {
      setResult(await send(blob.current, passcode));
      setPhase("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setPhase("recorded");
    }
  }

  const big = "h-20 w-full text-xl font-heading";

  return (
    <div className="flex flex-col gap-6">
      {phase === "idle" || phase === "done" ? (
        <Button className={big} onClick={start}>
          {phase === "done" ? "Record another" : "Record"}
        </Button>
      ) : null}

      {phase === "recording" ? (
        <>
          <p className="text-center text-5xl font-heading tabular-nums" aria-live="polite">
            {seconds}s <span className="text-lg font-base">of {MAX_SECONDS}</span>
          </p>
          <Button className={big} onClick={stop}>
            Stop
          </Button>
        </>
      ) : null}

      {phase === "recorded" || phase === "sending" ? (
        <>
          {localUrl ? (
            <div>
              <p className="mb-2">Your recording</p>
              <audio controls src={localUrl} className="w-full" />
            </div>
          ) : null}
          <Button className={big} onClick={submit} disabled={phase === "sending"}>
            {phase === "sending" ? "Sending…" : "Send"}
          </Button>
          <Button
            variant="neutral"
            className="h-12 w-full text-lg"
            onClick={start}
            disabled={phase === "sending"}
          >
            Record again
          </Button>
        </>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-base border-2 border-border bg-secondary-background p-4">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="rounded-base border-2 border-border bg-secondary-background p-4">
          {result.audioUrl ? (
            <audio controls src={result.audioUrl} className="mb-3 w-full" />
          ) : null}
          {result.lines.map((line) => (
            <p key={line} className="break-words">
              {line}
            </p>
          ))}
        </div>
      ) : null}

      <label className="flex flex-col gap-2">
        <span>Passcode</span>
        <input
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          autoComplete="off"
          className="h-12 rounded-base border-2 border-border bg-secondary-background px-3 text-lg"
        />
      </label>
    </div>
  );
}
