"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { SetupForm } from "@/components/setup-form";
import { Button } from "@/components/ui/button";
import { Notice, bigButton, linkButton, panel } from "@/components/ui/field";
import { api, type Me } from "@/lib/client/api";
import { inputClass, Field } from "@/components/ui/field";
import type { Group } from "@/lib/client/group";
import { LANGUAGES } from "@/lib/languages";

/** Invite link, members, and my own name and languages. */
export function SettingsScreen() {
  const { id } = useParams<{ id: string }>();
  const [group, setGroup] = useState<Group | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      const [g, m] = await Promise.all([api<Group>(`/api/groups/${id}`), api<Me>("/api/me")]);
      setGroup(g);
      setMe(m);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load settings.");
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once the browser session is available
    void load();
  }, [load]);

  if (!group || !me) return error ? <Notice>{error}</Notice> : <p>Loading…</p>;

  const link = `${window.location.origin}/join/${group.inviteCode}`;
  const langName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code;

  async function patch(path: string, body: unknown) {
    setError(null);
    try {
      await api(path, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the group.");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Could not copy. Press and hold the link to copy it.");
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl">{group.name}</h1>

      <section className="flex flex-col gap-3">
        <p>Send this link to the people you want in the group.</p>
        <p className={`${panel} break-all p-3 text-base`}>{link}</p>
        <Button className={bigButton} onClick={copy}>
          {copied ? "Copied" : "Copy invite link"}
        </Button>
      </section>

      <section>
        <p className="mb-2">Members</p>
        <ul className={panel}>
          {group.members.map((m) => (
            <li key={m.id} className="flex justify-between border-b-2 border-border px-4 py-3 last:border-b-0">
              <span>
                {m.name}
                {m.role === "owner" ? " (owner)" : ""}
              </span>
              <span>{langName(m.listenLang)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2">
          The show is made every day at {group.cutoffTime}, in up to 3 listening languages.
        </p>
      </section>

      {group.role === "owner" ? (
        <section>
          <Field label="What kind of group is this? It sets how the host talks.">
            <select value={group.type} onChange={(e) => patch(`/api/groups/${id}`, { type: e.target.value })} className={inputClass}>
              <option value="family">Family</option>
              <option value="friends">Friends</option>
              <option value="team">Team</option>
            </select>
          </Field>
          <label className="mt-4 flex min-h-12 items-center gap-3">
            <input
              type="checkbox"
              className="size-6"
              checked={group.giveToGet}
              onChange={(e) => patch(`/api/groups/${id}`, { giveToGet: e.target.checked })}
            />
            <span>Give a note to get the show</span>
          </label>
        </section>
      ) : null}

      <section>
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            className="size-6"
            checked={!group.missedMentionPaused}
            onChange={(e) => patch(`/api/groups/${id}/me`, { missedMentionPaused: !e.target.checked })}
          />
          <span>The host may say I was missed when I skip a day</span>
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <p className="text-xl font-heading">You</p>
        <SetupForm
          initial={me.profile}
          submitLabel="Save"
          onSaved={async () => {
            setSaved(true);
            await load();
          }}
        />
        {saved ? <p>Saved. A new listening language applies from the next show.</p> : null}
      </section>

      {error ? <Notice>{error}</Notice> : null}
      <Link href={`/g/${id}`} className={linkButton}>
        Back to the group
      </Link>
    </div>
  );
}
