"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Recorder, type SendResult } from "@/components/recorder";
import { Notice, linkButton, panel } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { niceDate, type Group } from "@/lib/client/group";

/** Group home: record a note for the next show, see who has sent one. */
export function GroupHome() {
  const { id } = useParams<{ id: string }>();
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setGroup(await api<Group>(`/api/groups/${id}`));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the group.");
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once the browser session is available
    void load();
  }, [load]);

  async function send(blob: Blob): Promise<SendResult> {
    const form = new FormData();
    form.append("audio", blob);
    const reply = await api<{ transcript: string; aired: boolean }>(`/api/groups/${id}/notes`, {
      method: "POST",
      body: form,
    });
    void load();
    return {
      lines: [
        reply.aired
          ? "Sent. This is what we heard:"
          : "Received, but this note will be kept out of the show because it may not be right for the whole group. Only you can see this.",
        reply.transcript,
      ],
    };
  }

  if (!group) return error ? <Notice>{error}</Notice> : <p>Loading…</p>;

  const mine = group.members.find((m) => m.id === group.me);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl">{group.name}</h1>
      {group.streak > 0 ? (
        <p className="text-xl font-heading">
          {group.streak === 1 ? "1 day" : `${group.streak} days`} in a row
        </p>
      ) : null}
      <p>
        {mine?.posted ? "Your note is in. " : ""}
        The next show is on {niceDate(group.openShow.date)} at {group.cutoffTime}.
      </p>

      <div className={`${panel} p-4`}>
        <p className="text-base">Today&apos;s question</p>
        <p className="text-xl font-heading">{group.openShow.question}</p>
      </div>

      <Recorder send={send} />

      {group.openShow.withheld > 0 ? (
        <Notice>
          {group.openShow.withheld === 1 ? "One of your notes is" : "Some of your notes are"} being
          kept out of the next show because it may not be right for the whole group. Only you can
          see this.
        </Notice>
      ) : null}

      {group.latestShowDate ? (
        <Link href={`/g/${id}/play`} className={linkButton}>
          Listen to the show of {niceDate(group.latestShowDate)}
        </Link>
      ) : null}

      <div>
        <p className="mb-2">For the next show</p>
        <ul className={panel}>
          {group.members.map((m) => (
            <li key={m.id} className="flex justify-between border-b-2 border-border px-4 py-3 last:border-b-0">
              <span>{m.name}</span>
              <span>{m.posted ? "Sent" : "Not yet"}</span>
            </li>
          ))}
        </ul>
      </div>

      {!group.latestShowDate || group.role === "owner" ? (
        <Link href={`/g/${id}/play`} className={linkButton}>
          {group.role === "owner" ? "Shows" : "Show"}
        </Link>
      ) : null}
      <Link href={`/g/${id}/settings`} className={linkButton}>
        Invite and settings
      </Link>
    </div>
  );
}
