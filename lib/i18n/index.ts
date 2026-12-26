import { en, type Key } from "./en";
import bn from "./locales/bn-IN.json";
import gu from "./locales/gu-IN.json";
import hi from "./locales/hi-IN.json";
import kn from "./locales/kn-IN.json";
import ml from "./locales/ml-IN.json";
import mr from "./locales/mr-IN.json";
import od from "./locales/od-IN.json";
import pa from "./locales/pa-IN.json";
import ta from "./locales/ta-IN.json";
import te from "./locales/te-IN.json";

const LOCALES: Record<string, Partial<Record<Key, string>>> = {
  "bn-IN": bn, "gu-IN": gu, "hi-IN": hi, "kn-IN": kn, "ml-IN": ml,
  "mr-IN": mr, "od-IN": od, "pa-IN": pa, "ta-IN": ta, "te-IN": te,
};

export type Vars = Record<string, string | number>;

/** A sentence in the given language, falling back to English line by line. */
export function translate(lang: string, key: Key, vars: Vars = {}): string {
  const text = LOCALES[lang]?.[key] || en[key];
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}

export const hasKey = (key: string): key is Key => key in en;
export type { Key };
