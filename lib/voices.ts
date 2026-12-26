import type { Lang } from "@/lib/languages";

/**
 * One Bulbul v4 Flash host voice per listening language. Telugu and English
 * were picked by ear (decisions D18, D19). The rest are conversational
 * personas taken from the docs and have not been listened to by anyone on
 * the project yet.
 */
export const HOST_VOICE: Record<Lang, string> = {
  "te-IN": "kavitha_te_conversation",
  "en-IN": "simran_en_conversation",
  "hi-IN": "kavya_hi_conversational",
  "bn-IN": "roopa_bn_conversational",
  "ta-IN": "meenakshi_ta_narration",
  "gu-IN": "pooja_gu_conversational",
  "kn-IN": "chaitra_kn_conversation",
  "ml-IN": "anagha_ml_companion",
  "mr-IN": "ishita_mr_conversational",
  "pa-IN": "anand_pa_conversation",
  "od-IN": "rashmita_or_companion",
};

/** English names, used only inside prompts to Sarvam 105B. */
export const LANGUAGE_NAME_EN: Record<Lang, string> = {
  "te-IN": "Telugu",
  "en-IN": "Indian English",
  "hi-IN": "Hindi",
  "bn-IN": "Bengali",
  "ta-IN": "Tamil",
  "gu-IN": "Gujarati",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "mr-IN": "Marathi",
  "pa-IN": "Punjabi",
  "od-IN": "Odia",
};
