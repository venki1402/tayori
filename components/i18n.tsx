"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError } from "@/lib/client/errors";
import { hasKey, translate, type Key, type Vars } from "@/lib/i18n";

export const STORAGE_KEY = "tayori-lang";

type Ctx = {
  lang: string;
  setLang: (lang: string) => void;
  t: (key: Key, vars?: Vars) => string;
  /** A date such as "27 December", in the interface language. */
  date: (day: string) => string;
  /** An error as a sentence in the interface language. */
  problem: (err: unknown) => string;
};

const LangContext = createContext<Ctx | null>(null);

/**
 * Holds the interface language, which is the member's listening language.
 * It is remembered in this browser so screens are in the right language
 * before the profile has loaded.
 */
/** Browsers call Odia "or"; Sarvam and Tayori call it "od". */
const browserLocale = (lang: string) => (lang === "od-IN" ? "or-IN" : lang);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState("en-IN");

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage only exists in the browser, so this cannot be the initial state
    if (saved) setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = browserLocale(lang).split("-")[0] ?? "en";
  }, [lang]);

  const setLang = useCallback((next: string) => {
    localStorage.setItem(STORAGE_KEY, next);
    setLangState(next);
  }, []);

  const value = useMemo<Ctx>(() => {
    const t = (key: Key, vars?: Vars) => translate(lang, key, vars);
    return {
      lang,
      setLang,
      t,
      date: (day) =>
        new Date(`${day}T00:00:00Z`).toLocaleDateString(browserLocale(lang), { day: "numeric", month: "long", timeZone: "UTC" }),
      problem: (err) => {
        if (err instanceof ApiError) {
          const key = `err.${err.code}`;
          return hasKey(key) ? t(key) : err.message;
        }
        // fetch itself throws a TypeError when there is no connection.
        if (err instanceof TypeError) return t("err.offline");
        return t("err.unknown");
      },
    };
  }, [lang, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): Ctx {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useLang needs LangProvider");
  return ctx;
}
