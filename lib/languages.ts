/** The 11 languages every Sarvam model in the pipeline covers (decision D4). */
export const LANGUAGES = [
  { code: "hi-IN", name: "हिन्दी" },
  { code: "bn-IN", name: "বাংলা" },
  { code: "ta-IN", name: "தமிழ்" },
  { code: "te-IN", name: "తెలుగు" },
  { code: "gu-IN", name: "ગુજરાતી" },
  { code: "kn-IN", name: "ಕನ್ನಡ" },
  { code: "ml-IN", name: "മലയാളം" },
  { code: "mr-IN", name: "मराठी" },
  { code: "pa-IN", name: "ਪੰਜਾਬੀ" },
  { code: "od-IN", name: "ଓଡ଼ିଆ" },
  { code: "en-IN", name: "English" },
] as const;

export type Lang = (typeof LANGUAGES)[number]["code"];

export function isLang(value: unknown): value is Lang {
  return LANGUAGES.some((l) => l.code === value);
}
