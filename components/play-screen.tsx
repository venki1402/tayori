"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GuestGate } from "@/components/guest-gate";
import { useLang } from "@/components/i18n";
import { Recorder, type SendResult } from "@/components/recorder";
import { Button } from "@/components/ui/button";
import { Field, Notice, bigButton, inputClass, linkButton, panel } from "@/components/ui/field";
import { api, postJson, type Me } from "@/lib/client/api";
import type { Group } from "@/lib/client/group";
import { hasKey } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/languages";

type Segment =
  | { type: "host"; text: string; url: string }
  | { type: "clip"; noteId: string; speaker: string; seconds: number; headline: boolean; url: string };

type Show =
  /** Give-to-get: nothing but the date until this member has sent a note. */
  | { date: string; locked: true; latest: true }
  | {
      date: string;
      locked: false;
      /** False for a show opened from "Earlier shows". */
      latest: boolean;
      lang: string;
      inMyLanguage: boolean;
      rebuildsLeft: number;
      /** The written summary, for team groups. */
      summary: string | null;
      segments: Segment[];
    };

/**
 * The latest show, or with ?date= an earlier one. Each show gets a player
 * of its own, so nothing is left playing when the member moves between them.
 */
export function PlayScreen() {
  const wanted = useSearchParams().get("date") ?? undefined;
  return <Player key={wanted ?? "latest"} wanted={wanted} />;
}

/** One show, and for the owner on the latest one, closing the next early. */
function Player({ wanted }: { wanted?: string }) {
  const { id } = useParams<{ id: string }>();
  const query = wanted ? `?date=${encodeURIComponent(wanted)}` : "";
  const { t, date, setLang, problem } = useLang();
  const [show, setShow] = useState<Show | null | undefined>(undefined);
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  // What was said in each clip, in my language, once I have asked for it.
  const [texts, setTexts] = useState<Record<string, string>>({});
  // The clip a voice reply is being recorded for, if any.
  const [replyingTo, setReplyingTo] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, g] = await Promise.all([
        api<{ show: Show | null }>(`/api/groups/${id}/show${query}`),
        api<Group>(`/api/groups/${id}`),
      ]);
      setShow(s.show);
      setGroup(g);
    } catch (err) {
      setError(problem(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the group changes
  }, [id]);

  useEffect(() => {
     
    void load();
  }, [load]);

  async function sendNote(blob: Blob, replyTo?: string): Promise<SendResult> {
    const form = new FormData();
    form.append("audio", blob);
    if (replyTo) form.append("replyTo", replyTo);
    const reply = await api<{ transcript: string }>(`/api/groups/${id}/notes`, { method: "POST", body: form });
    if (!replyTo) void load();
    return { lines: [replyTo ? t("rec.sent_reply") : t("rec.sent"), reply.transcript] };
  }

  async function read(noteId: string) {
    setTexts((all) => ({ ...all, [noteId]: "…" }));
    try {
      const reply = await api<{ text: string }>(`/api/groups/${id}/notes/${noteId}/text`);
      setTexts((all) => ({ ...all, [noteId]: reply.text }));
    } catch (err) {
      setTexts((all) => ({ ...all, [noteId]: problem(err) }));
    }
  }

  async function build(showDate?: string) {
    setBusy(true);
    setError(null);
    try {
      const result = await postJson<{ status: string }>(`/api/groups/${id}/build`, showDate ? { date: showDate } : {});
      if (result.status === "limit") setError(t("play.limit"));
      if (result.status === "building") setError(t("play.building"));
      if (result.status === "empty") setError(t("play.empty"));
      audio.current?.pause();
      setCurrent(-1);
      setPlaying(false);
      await load();
    } catch (err) {
      setError(problem(err));
      await load();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Hear the same show in another language. This changes the language I
   * listen in, exactly as the settings screen would, then loads the show
   * again; a show that has that language answers with it.
   */
  async function listenIn(lang: string) {
    audio.current?.pause();
    setPlaying(false);
    setCurrent(-1);
    setTexts({});
    setError(null);
    try {
      const profile = (await api<Me>("/api/me")).profile;
      if (!profile) return;
      await postJson("/api/profile", { ...profile, listenLang: lang });
      setLang(lang);
      await load();
    } catch (err) {
      setError(problem(err));
    }
  }

  async function download() {
    setPreparing(true);
    setError(null);
    try {
      const file = await api<{ url: string }>(`/api/groups/${id}/show/mp3${query}`, { method: "POST" });
      window.location.href = file.url;
    } catch (err) {
      setError(problem(err));
    } finally {
      setPreparing(false);
    }
  }

  const open = show && !show.locked ? show : null;
  const segments = open?.segments ?? [];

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
        setError(t("play.paused_by_browser"));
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

  if (show === undefined || !group) {
    if (!error) return <p>{t("app.loading")}</p>;
    // For example a day that has no show for this member.
    return (
      <div className="flex flex-col gap-6">
        <Notice>{error}</Notice>
        {wanted ? (
          <Link href={`/g/${id}/play`} className={linkButton}>
            {t("play.latest")}
          </Link>
        ) : null}
        <Link href={`/g/${id}`} className={linkButton}>
          {t("app.back_record")}
        </Link>
      </div>
    );
  }

  const next = group.openShow;
  // An earlier show is for listening: no voice reply (it would air days
  // after what it answers), no remake, no closing the next show from here.
  const earlier = !!open && !open.latest;
  const canClose = group.role === "owner" && next.noteCount > 0 && next.status !== "building";
  const myLang = group.members.find((m) => m.id === group.me)?.listenLang ?? "en-IN";
  const languageName = LANGUAGES.find((l) => l.code === open?.lang)?.name ?? open?.lang ?? "";
  const failKey = `err.${next.failReason}`;
  const small = "min-h-12 w-full border-t-2 border-border px-4 py-3 text-left underline";

  return (
    <div className="flex flex-col gap-6">
      <audio ref={audio} onEnded={() => playFrom(current + 1)} preload="auto" />

      {show?.locked ? (
        <>
          <h1 className="text-3xl">{t("play.title", { date: date(show.date) })}</h1>
          <p>{t("play.locked")}</p>
          <Recorder send={(blob) => sendNote(blob)} />
        </>
      ) : open ? (
        <>
          <h1 className="text-3xl">{t("play.title", { date: date(open.date) })}</h1>
          {group.demo ? (
            <Field label={t("play.listen_in")}>
              <select
                value={myLang}
                onChange={(e) => listenIn(e.target.value)}
                className={inputClass}
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {!open.inMyLanguage ? (
            <p>{t(group.demo ? "play.demo_other_lang" : "play.other_lang", { language: languageName })}</p>
          ) : null}
          <Button className={bigButton} onClick={toggle}>
            {playing ? t("play.pause") : current >= 0 ? t("play.continue") : t("play.play")}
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
                      {s.headline ? `${t("play.headline")} · ` : ""}
                      {s.speaker} · {t("play.seconds", { n: Math.round(s.seconds) })}
                    </span>
                  )}
                </button>
                {s.type === "clip" ? (
                  texts[s.noteId] ? (
                    <p className="border-t-2 border-border px-4 py-3">{texts[s.noteId]}</p>
                  ) : (
                    <button onClick={() => read(s.noteId)} className={small}>
                      {t("play.read", { name: s.speaker })}
                    </button>
                  )
                ) : null}
                {s.type === "clip" && !earlier ? (
                  replyingTo === s.noteId ? (
                    <div className="border-t-2 border-border p-4">
                      <p className="mb-3">{t("play.reply_note", { name: s.speaker })}</p>
                      <GuestGate group={group} onNamed={load}>
                        <Recorder quiet label={t("rec.reply")} send={(blob) => sendNote(blob, s.noteId)} />
                      </GuestGate>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        audio.current?.pause();
                        setPlaying(false);
                        setReplyingTo(s.noteId);
                      }}
                      className={small}
                    >
                      {t("play.reply", { name: s.speaker })}
                    </button>
                  )
                ) : null}
              </li>
            ))}
          </ol>
          {open.summary ? (
            <div className={`${panel} p-4`}>
              <p className="mb-2 font-heading">{t("play.summary")}</p>
              <p className="whitespace-pre-line text-base">{open.summary}</p>
            </div>
          ) : null}
          <Button variant="neutral" className="h-12 w-full text-lg" disabled={preparing} onClick={download}>
            {preparing ? t("play.preparing") : t("play.download")}
          </Button>
        </>
      ) : (
        <>
          <h1 className="text-3xl">{t("play.none_title")}</h1>
          <p>{t("play.first", { date: date(next.date), time: group.cutoffTime })}</p>
        </>
      )}

      {next.failReason ? (
        <Notice>
          {t("group.failed")} {hasKey(failKey) ? t(failKey) : t("err.unknown")}
        </Notice>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}

      {group.role === "owner" && !earlier ? (
        <div className={`${panel} flex flex-col gap-3 p-4`}>
          {group.demo ? <p>{t("demo.hint")}</p> : null}
          <p>
            {next.noteCount === 1
              ? t("play.next_one", { date: date(next.date) })
              : t("play.next_many", { date: date(next.date), n: next.noteCount })}
          </p>
          {canClose ? (
            <Button variant={open ? "neutral" : "default"} className="h-auto min-h-14 w-full whitespace-normal py-2 text-lg" disabled={busy} onClick={() => build()}>
              {busy ? t("play.making") : t("play.close")}
            </Button>
          ) : null}
          {open && open.rebuildsLeft > 0 ? (
            <Button variant="neutral" className="h-auto min-h-12 w-full whitespace-normal py-2 text-lg" disabled={busy} onClick={() => build(open.date)}>
              {busy ? t("play.working") : t("play.remake", { n: open.rebuildsLeft })}
            </Button>
          ) : null}
        </div>
      ) : null}

      {earlier ? (
        <Link href={`/g/${id}/play`} className={linkButton}>
          {t("play.latest")}
        </Link>
      ) : null}
      {group.earlierShows > 0 ? (
        <Link href={`/g/${id}/shows`} className={linkButton}>
          {t("group.earlier")}
        </Link>
      ) : null}
      <Link href={`/g/${id}`} className={linkButton}>
        {t("app.back_record")}
      </Link>
    </div>
  );
}
