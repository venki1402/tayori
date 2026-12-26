"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Recorder, type SendResult } from "@/components/recorder";
import { Button } from "@/components/ui/button";
import { Notice, bigButton, linkButton, panel } from "@/components/ui/field";
import { api, postJson } from "@/lib/client/api";
import { niceDate, type Group } from "@/lib/client/group";
import { LANGUAGES } from "@/lib/languages";

type Segment =
  | { type: "host"; text: string; url: string }
  | { type: "clip"; noteId: string; speaker: string; seconds: number; headline: boolean; url: string };

type Show = {
  date: string;
  /** Give-to-get: true until this member has sent a note. */
  locked: boolean;
  lang: string;
  inMyLanguage: boolean;
  rebuildsLeft: number;
  segments: Segment[];
};

/** The latest show, and for the owner, closing the next one early. */
export function PlayScreen() {
  const { id } = useParams<{ id: string }>();
  const [show, setShow] = useState<Show | null | undefined>(undefined);
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  // What was said in each clip, in my language, once I have asked for it.
  const [texts, setTexts] = useState<Record<string, string>>({});
  // The clip a voice reply is being recorded for, if any.
  const [replyingTo, setReplyingTo] = useState<string | null>(null);

  async function sendNote(blob: Blob, replyTo?: string): Promise<SendResult> {
    const form = new FormData();
    form.append("audio", blob);
    if (replyTo) form.append("replyTo", replyTo);
    const reply = await api<{ transcript: string }>(`/api/groups/${id}/notes`, { method: "POST", body: form });
    if (!replyTo) void load();
    return {
      lines: [replyTo ? "Sent. Your reply will be in the next show." : "Sent. This is what we heard:", reply.transcript],
    };
  }

  async function read(noteId: string) {
    setTexts((t) => ({ ...t, [noteId]: "…" }));
    try {
      const reply = await api<{ text: string }>(`/api/groups/${id}/notes/${noteId}/text`);
      setTexts((t) => ({ ...t, [noteId]: reply.text }));
    } catch (err) {
      setTexts((t) => ({ ...t, [noteId]: err instanceof Error ? err.message : "Could not load." }));
    }
  }

  const load = useCallback(async () => {
    try {
      const [s, g] = await Promise.all([
        api<{ show: Show | null }>(`/api/groups/${id}/show`),
        api<Group>(`/api/groups/${id}`),
      ]);
      setShow(s.show);
      setGroup(g);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the show.");
    }
  }, [id]);

  useEffect(() => {
     
    void load();
  }, [load]);

  async function build(date?: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await postJson<{ status: string }>(`/api/groups/${id}/build`, date ? { date } : {});
      if (result.status === "limit") setError("This show has been rebuilt as often as allowed.");
      if (result.status === "building") setError("The show is already being made. Check back in a minute.");
      if (result.status === "empty") setError("Nobody sent a note, so there is no show.");
      audio.current?.pause();
      setCurrent(-1);
      setPlaying(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not make the show.");
    } finally {
      setBusy(false);
    }
  }

  const segments = show && !show.locked ? show.segments : [];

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

  if (show === undefined || !group) return error ? <Notice>{error}</Notice> : <p>Loading…</p>;

  const open = group.openShow;
  const canClose = group.role === "owner" && open.noteCount > 0 && open.status !== "building";
  const languageName = LANGUAGES.find((l) => l.code === show?.lang)?.name ?? show?.lang;

  return (
    <div className="flex flex-col gap-6">
      <audio ref={audio} onEnded={() => playFrom(current + 1)} preload="auto" />

      {show?.locked ? (
        <>
          <h1 className="text-3xl">Show of {niceDate(show.date)}</h1>
          <p>
            In this group you give a note to get the show. Send yours and it opens straight away.
          </p>
          <Recorder send={(blob) => sendNote(blob)} />
        </>
      ) : show ? (
        <>
          <h1 className="text-3xl">Show of {niceDate(show.date)}</h1>
          {!show.inMyLanguage ? (
            <p>This show was made before you joined, so it is in {languageName}.</p>
          ) : null}
          <Button className={bigButton} onClick={toggle}>
            {playing ? "Pause" : current >= 0 ? "Continue" : "Play"}
          </Button>
          <ol className={panel}>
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
                      {s.headline ? "Headline · " : ""}
                      {s.speaker} · {Math.round(s.seconds)} s
                    </span>
                  )}
                </button>
                {s.type === "clip" ? (
                  texts[s.noteId] ? (
                    <p className="border-t-2 border-border px-4 py-3">{texts[s.noteId]}</p>
                  ) : (
                    <button
                      onClick={() => read(s.noteId)}
                      className="min-h-12 w-full border-t-2 border-border px-4 py-3 text-left underline"
                    >
                      Read what {s.speaker} said
                    </button>
                  )
                ) : null}
                {s.type === "clip" ? (
                  replyingTo === s.noteId ? (
                    <div className="border-t-2 border-border p-4">
                      <p className="mb-3">Your reply to {s.speaker} goes in the next show.</p>
                      <Recorder label="Reply" send={(blob) => sendNote(blob, s.noteId)} />
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        audio.current?.pause();
                        setPlaying(false);
                        setReplyingTo(s.noteId);
                      }}
                      className="min-h-12 w-full border-t-2 border-border px-4 py-3 text-left underline"
                    >
                      Reply to {s.speaker} by voice
                    </button>
                  )
                ) : null}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <h1 className="text-3xl">No show yet</h1>
          <p>
            The first show arrives on {niceDate(open.date)} at {group.cutoffTime}.
          </p>
        </>
      )}

      {error ? <Notice>{error}</Notice> : null}

      {group.role === "owner" ? (
        <div className={`${panel} flex flex-col gap-3 p-4`}>
          <p>
            Next show, {niceDate(open.date)}:{" "}
            {open.noteCount === 1 ? "1 note" : `${open.noteCount} notes`} in so far.
          </p>
          {canClose ? (
            <Button
              variant={show && !show.locked ? "neutral" : "default"}
              className="h-14 w-full text-lg"
              disabled={busy}
              onClick={() => build()}
            >
              {busy ? "Making the show…" : "Close it now and make the show"}
            </Button>
          ) : null}
          {show && !show.locked && show.rebuildsLeft > 0 ? (
            <Button variant="neutral" className="h-12 w-full text-lg" disabled={busy} onClick={() => build(show.date)}>
              {busy ? "Working…" : `Remake the show above (${show.rebuildsLeft} left)`}
            </Button>
          ) : null}
        </div>
      ) : null}

      <Link href={`/g/${id}`} className={linkButton}>
        Back to recording
      </Link>
    </div>
  );
}
