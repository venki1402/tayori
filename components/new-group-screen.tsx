"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLang } from "@/components/i18n";
import { SetupForm } from "@/components/setup-form";
import { Button } from "@/components/ui/button";
import { Field, Notice, inputClass } from "@/components/ui/field";
import { api, postJson, type Me, type Profile } from "@/lib/client/api";
import { ensureSession, hasSession } from "@/lib/client/supabase";

const TYPES = ["family", "friends", "team"] as const;

/** Create a group: your details first if we do not have them, then the group. */
export function NewGroupScreen() {
  const router = useRouter();
  const { t, problem } = useLang();
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("family");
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
      setError(problem(err));
      setBusy(false);
    }
  }

  if (profile === undefined) return <p>{t("app.loading")}</p>;
  if (profile === null) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="text-4xl">{t("home.new_title")}</h1>
        <p>{t("setup.first")}</p>
        <SetupFormWithSession onSaved={setProfile} />
      </div>
    );
  }

  return (
    <form onSubmit={create} className="flex flex-col gap-6">
      <h1 className="text-4xl">{t("home.new_title")}</h1>
      <Field label={t("new.name")}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required className={inputClass} />
      </Field>
      <Field label={t("new.kind")}>
        <select value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
          {TYPES.map((value) => (
            <option key={value} value={value}>
              {t(`type.${value}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("new.code")}>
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
        {busy ? t("new.creating") : t("new.create")}
      </Button>
    </form>
  );
}

/** The setup form, but it creates the anonymous account just before saving. */
export function SetupFormWithSession({ onSaved }: { onSaved: (p: Profile) => void | Promise<void> }) {
  const { t, problem } = useLang();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ensureSession().then(
      () => setReady(true),
      (err: unknown) => setError(problem(err)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start the session once
  }, []);
  if (error) return <Notice>{error}</Notice>;
  if (!ready) return <p>{t("app.loading")}</p>;
  return <SetupForm submitKey="app.continue" onSaved={onSaved} />;
}
