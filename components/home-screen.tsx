"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PasscodeGate } from "@/components/passcode-gate";
import { Recorder, type SendResult } from "@/components/recorder";
import { api } from "@/lib/client/api";

type Member = { id: string; name: string; role: string; postedToday: boolean };
type Language = { code: string; name: string };
type Group = {
  name: string;
  noteCount: number;
  episodeStatus: string;
  members: Member[];
  languages: Language[];
};

const ME_KEY = "tayori-me";
const SPEAK_KEY = "tayori-speak";

/** Group home: pick who you are, record a note, then go to the show. */
export function HomeScreen() {
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState("");
  const [speak, setSpeak] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api<Group>("/api/group");
      setGroup(data);
      setError(null);
      const saved = localStorage.getItem(ME_KEY);
      setMe((current) => current || (data.members.some((m) => m.id === saved) ? saved! : ""));
      const savedSpeak = localStorage.getItem(SPEAK_KEY);
      setSpeak(
        (current) =>
          current ||
          (data.languages.some((l) => l.code === savedSpeak) ? savedSpeak! : data.languages[0]?.code) ||
          "",
      );
    } catch (err) {
      setGroup(null);
      setError(err instanceof Error ? err.message : "Could not load the group.");
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load needs the passcode from localStorage, which only exists in the browser
    void load();
  }, [load]);

  async function send(blob: Blob): Promise<SendResult> {
    const form = new FormData();
    form.append("audio", blob);
    form.append("userId", me);
    form.append("language", speak);
    const reply = await api<{ transcript: string; clipSec: number }>("/api/notes", {
      method: "POST",
      body: form,
    });
    void load();
    return {
      lines: ["Sent. This is what we heard:", reply.transcript],
    };
  }

  if (!group) {
    return error ? (
      <PasscodeGate onSaved={load} message={error === "Wrong passcode" ? undefined : error} />
    ) : (
      <p>Loading…</p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-xl font-heading">{group.name}</p>

      <label className="flex flex-col gap-2">
        <span>Who are you?</span>
        <select
          value={me}
          onChange={(e) => {
            setMe(e.target.value);
            localStorage.setItem(ME_KEY, e.target.value);
          }}
          className="h-12 rounded-base border-2 border-border bg-secondary-background px-3 text-lg"
        >
          <option value="">Choose your name</option>
          {group.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-2">
        <span>I will speak in</span>
        <select
          value={speak}
          onChange={(e) => {
            setSpeak(e.target.value);
            localStorage.setItem(SPEAK_KEY, e.target.value);
          }}
          className="h-12 rounded-base border-2 border-border bg-secondary-background px-3 text-lg"
        >
          {group.languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </select>
      </label>

      {me ? <Recorder send={send} /> : null}

      <div>
        <p className="mb-2">Today</p>
        <ul className="rounded-base border-2 border-border bg-secondary-background">
          {group.members.map((m) => (
            <li key={m.id} className="flex justify-between border-b-2 border-border px-4 py-3 last:border-b-0">
              <span>{m.name}</span>
              <span>{m.postedToday ? "Sent" : "Not yet"}</span>
            </li>
          ))}
        </ul>
      </div>

      <Link
        href="/play"
        className="flex h-12 items-center justify-center rounded-base border-2 border-border bg-secondary-background text-lg"
      >
        {group.episodeStatus === "ready" ? "Listen to today's show" : "Today's show"}
      </Link>
    </div>
  );
}
