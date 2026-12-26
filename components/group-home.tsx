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
    const reply = await api<{ transcript: string }>(`/api/groups/${id}/notes`, {
      method: "POST",
      body: form,
    });
    void load();
    return { lines: ["Sent. This is what we heard:", reply.transcript] };
  }

  if (!group) return error ? <Notice>{error}</Notice> : <p>Loading…</p>;

  const mine = group.members.find((m) => m.id === group.me);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl">{group.name}</h1>
      <p>
        {mine?.posted ? "Your note is in. " : ""}
        The next show is on {niceDate(group.openShow.date)} at {group.cutoffTime}.
      </p>

      <Recorder send={send} />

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
