"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { PasscodeGate } from "@/components/passcode-gate";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";

type Segment =
  | { type: "host"; text: string; url: string }
  | { type: "clip"; speaker: string; seconds: number; url: string };

type Show = {
  status: "none" | "building" | "ready" | "failed" | "empty";
  noteCount: number;
  rebuildsLeft: number;
  lang: string;
  languages: { code: string; name: string }[];
  segments?: Segment[];
};

const LISTEN_KEY = "tayori-listen";

/** Today's show: close it if it is not built yet, otherwise play it. */
export function PlayScreen() {
  const [show, setShow] = useState<Show | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsPasscode, setNeedsPasscode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  const load = useCallback(async (lang?: string) => {
    try {
      const want = lang ?? localStorage.getItem(LISTEN_KEY) ?? "";
      setShow(await api<Show>(`/api/episodes/today?lang=${encodeURIComponent(want)}`));
      setError(null);
      setNeedsPasscode(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not load the show.";
      setNeedsPasscode(message === "Wrong passcode");
      setError(message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load needs the passcode from localStorage, which only exists in the browser
    void load();
  }, [load]);

  async function build(force: boolean) {
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ status: string }>("/api/episodes/build", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ force }),
      });
      if (result.status === "limit") setError("This show has been rebuilt as often as allowed today.");
      if (result.status === "building") setError("The show is already being built. Check back in a minute.");
      setCurrent(-1);
      setPlaying(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the show.");
    } finally {
      setBusy(false);
    }
  }

  const segments = show?.segments ?? [];

  // Every segment plays through the one audio element. The first play() comes
  // from a tap, which is what lets phones start the later ones on their own.
  function playFrom(index: number) {
    const el = audio.current;
    const segment = segments[index];
    if (!el || !segment) {
      setPlaying(false);
      setCurrent(-1);
      return;
    }
    setCurrent(index);
    el.src = segment.url;
    el.play().then(
      () => setPlaying(true),
      () => {
        setPlaying(false);
        setError("Your browser paused the show. Tap Play to continue.");
      },
    );
  }

  function toggle() {
    const el = audio.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else if (current >= 0 && el.src) {
      el.play().then(() => setPlaying(true), () => setPlaying(false));
    } else {
      playFrom(0);
    }
  }

  const big = "h-20 w-full text-xl font-heading";

  function switchLanguage(code: string) {
    localStorage.setItem(LISTEN_KEY, code);
    audio.current?.pause();
    setPlaying(false);
    setCurrent(-1);
    void load(code);
  }

  if (needsPasscode) return <PasscodeGate onSaved={() => load()} />;
  if (!show) return <p>{error ?? "Loading…"}</p>;

  return (
    <div className="flex flex-col gap-6">
      <audio ref={audio} onEnded={() => playFrom(current + 1)} preload="auto" />

      <label className="flex flex-col gap-2">
        <span>I will listen in</span>
        <select
          value={show.lang}
          onChange={(e) => switchLanguage(e.target.value)}
          className="h-12 rounded-base border-2 border-border bg-secondary-background px-3 text-lg"
        >
          {show.languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>

      {show.status === "ready" ? (
        <>
          <Button className={big} onClick={toggle}>
            {playing ? "Pause" : current >= 0 ? "Continue" : "Play"}
          </Button>
          <ol className="rounded-base border-2 border-border bg-secondary-background">
            {segments.map((s, i) => (
              <li key={i} className="border-b-2 border-border last:border-b-0">
                <button
                  onClick={() => playFrom(i)}
                  className={`min-h-12 w-full px-4 py-3 text-left ${i === current ? "bg-main" : ""}`}
                >
                  {s.type === "host" ? (
                    <span>{s.text}</span>
                  ) : (
                    <span className="font-heading">
                      {s.speaker} · {Math.round(s.seconds)} s
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ol>
          {show.rebuildsLeft > 0 ? (
            <Button
              variant="neutral"
              className="h-12 w-full text-lg"
              disabled={busy}
              onClick={() => build(true)}
            >
              {busy ? "Rebuilding…" : `Rebuild the show (${show.rebuildsLeft} left)`}
            </Button>
          ) : null}
        </>
      ) : show.status === "building" ? (
        <>
          <p>The show is being put together. This takes about a minute.</p>
          <Button className={big} onClick={() => load()}>
            Check again
          </Button>
        </>
      ) : show.noteCount === 0 ? (
        <p>Nobody has sent a note today, so there is no show yet.</p>
      ) : (
        <>
          <p>
            {show.noteCount === 1 ? "1 note is" : `${show.noteCount} notes are`} in.{" "}
            {show.status === "failed"
              ? "The last attempt to build the show failed."
              : "Closing the show makes today's episode."}
          </p>
          <Button className={big} disabled={busy} onClick={() => build(show.status !== "none")}>
            {busy ? "Making the show…" : "Close today's show"}
          </Button>
        </>
      )}

      {error && !needsPasscode ? (
        <p role="alert" className="rounded-base border-2 border-border bg-secondary-background p-4">
          {error}
        </p>
      ) : null}

      <Link
        href="/"
        className="flex h-12 items-center justify-center rounded-base border-2 border-border bg-secondary-background text-lg"
      >
        Back to recording
      </Link>
    </div>
  );
}
