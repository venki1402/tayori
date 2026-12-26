"use client";

import { useState } from "react";
import { useLang } from "@/components/i18n";
import { Button } from "@/components/ui/button";
import { Field, Notice, inputClass } from "@/components/ui/field";
import { postJson, type Profile } from "@/lib/client/api";
import { LANGUAGES } from "@/lib/languages";

/** Name and the two languages. Used on first visit and in settings. */
export function SetupForm({
  initial,
  submitKey,
  onSaved,
}: {
  initial?: Profile | null;
  submitKey: "app.continue" | "app.save";
  onSaved: (profile: Profile) => void | Promise<void>;
}) {
  const { t, lang, setLang, problem } = useLang();
  const [name, setName] = useState(initial?.name ?? "");
  const [speakLang, setSpeak] = useState(initial?.speakLang ?? lang);
  const [listenLang, setListen] = useState(initial?.listenLang ?? lang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const profile = { name: name.trim(), speakLang, listenLang };
      await postJson("/api/profile", profile);
      // The interface follows the listening language from here on.
      setLang(listenLang);
      await onSaved(profile);
    } catch (err) {
      setError(problem(err));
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
      <Field label={t("setup.name")}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          required
          autoComplete="given-name"
          className={inputClass}
        />
      </Field>
      <Field label={t("setup.speak")}>
        <select value={speakLang} onChange={(e) => setSpeak(e.target.value)} className={inputClass}>
          {options}
        </select>
      </Field>
      <Field label={t("setup.listen")}>
        <select value={listenLang} onChange={(e) => setListen(e.target.value)} className={inputClass}>
          {options}
        </select>
      </Field>
      {error ? <Notice>{error}</Notice> : null}
      <Button type="submit" disabled={busy} className="h-16 w-full text-xl font-heading">
        {busy ? t("app.saving") : t(submitKey)}
      </Button>
    </form>
  );
}
