"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Notice, inputClass } from "@/components/ui/field";
import { postJson, type Profile } from "@/lib/client/api";
import { LANGUAGES } from "@/lib/languages";

/** Name and the two languages. Used on first visit and in settings. */
export function SetupForm({
  initial,
  submitLabel,
  onSaved,
}: {
  initial?: Profile | null;
  submitLabel: string;
  onSaved: (profile: Profile) => void | Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [speakLang, setSpeak] = useState(initial?.speakLang ?? "hi-IN");
  const [listenLang, setListen] = useState(initial?.listenLang ?? "hi-IN");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const profile = { name: name.trim(), speakLang, listenLang };
      await postJson("/api/profile", profile);
      await onSaved(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }

  const options = LANGUAGES.map((l) => (
    <option key={l.code} value={l.code}>
      {l.name}
    </option>
  ));

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
      <Field label="Your name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          required
          autoComplete="given-name"
          className={inputClass}
        />
      </Field>
      <Field label="I speak in">
        <select value={speakLang} onChange={(e) => setSpeak(e.target.value)} className={inputClass}>
          {options}
        </select>
      </Field>
      <Field label="I listen in">
        <select value={listenLang} onChange={(e) => setListen(e.target.value)} className={inputClass}>
          {options}
        </select>
      </Field>
      {error ? <Notice>{error}</Notice> : null}
      <Button type="submit" disabled={busy} className="h-16 w-full text-xl font-heading">
        {busy ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
