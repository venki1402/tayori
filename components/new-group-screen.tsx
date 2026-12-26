"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SetupForm } from "@/components/setup-form";
import { Button } from "@/components/ui/button";
import { Field, Notice, inputClass } from "@/components/ui/field";
import { api, postJson, type Me, type Profile } from "@/lib/client/api";
import { ensureSession, hasSession } from "@/lib/client/supabase";

const TYPES = [
  { value: "family", label: "Family" },
  { value: "friends", label: "Friends" },
  { value: "team", label: "Team" },
];

/** Create a group: your details first if we do not have them, then the group. */
export function NewGroupScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [type, setType] = useState("family");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setProfile((await hasSession()) ? (await api<Me>("/api/me")).profile : null);
      } catch {
        setProfile(null);
      }
    })();
  }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const group = await postJson<{ id: string }>("/api/groups", { name, type, code });
      router.push(`/g/${group.id}/settings`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the group.");
      setBusy(false);
    }
  }

  if (profile === undefined) return <p>Loading…</p>;
  if (profile === null) {
    return (
      <div className="flex flex-col gap-6">
        <p>First, tell the group who you are.</p>
        <SetupFormWithSession onSaved={setProfile} />
      </div>
    );
  }

  return (
    <form onSubmit={create} className="flex flex-col gap-6">
      <Field label="Group name">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={inputClass} />
      </Field>
      <Field label="What kind of group?">
        <select value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
          {TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Creation code">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          required
          autoComplete="off"
          autoCapitalize="none"
          className={inputClass}
        />
      </Field>
      {error ? <Notice>{error}</Notice> : null}
      <Button type="submit" disabled={busy} className="h-16 w-full text-xl font-heading">
        {busy ? "Creating…" : "Create group"}
      </Button>
    </form>
  );
}

/** The setup form, but it creates the anonymous account just before saving. */
export function SetupFormWithSession({ onSaved }: { onSaved: (p: Profile) => void | Promise<void> }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ensureSession().then(
      () => setReady(true),
      (err: unknown) => setError(err instanceof Error ? err.message : "Could not start."),
    );
  }, []);
  if (error) return <Notice>{error}</Notice>;
  if (!ready) return <p>Loading…</p>;
  return <SetupForm submitLabel="Continue" onSaved={onSaved} />;
}
