import type { Lang } from "@/lib/languages";
import { HOST_VOICE } from "@/lib/voices";

export type GroupType = "family" | "friends" | "team";
export const GROUP_TYPES: GroupType[] = ["family", "friends", "team"];
export const isGroupType = (v: unknown): v is GroupType => GROUP_TYPES.includes(v as GroupType);

type Persona = {
  /** Who the listeners are, as the host would think of them. */
  audience: string;
  /** How the host sounds. Goes straight into the script prompt. */
  manner: string;
};

export const PERSONAS: Record<GroupType, Persona> = {
  family: {
    audience: "one family",
    manner:
      "You sound like a loving relative at home: warm, affectionate, proud of everyone, a little playful. You use the gentle, respectful words a family uses with each other.",
  },
  friends: {
    audience: "a group of close friends",
    manner:
      "You sound like the funniest friend in the group: quick, cheeky, casual, full of banter. You tease people the way a close friend does, always fondly, and never about their looks, their money or their failures. You use the slang friends use with each other.",
  },
  team: {
    audience: "a team that works together",
    manner:
      "You sound like a friendly colleague running a quick stand-up: brisk, upbeat, clear, encouraging. You are informal but you stay professional.",
  },
};

// A second voice for friends groups, where the language has one. Telugu and
// English were heard and approved; Hindi is taken from the docs unheard.
const FRIENDS_VOICE: Partial<Record<Lang, string>> = {
  "te-IN": "charan_te_companion",
  "en-IN": "deven_en_conversation",
  "hi-IN": "rahul_hi_conversational",
};

export function hostVoice(type: GroupType, lang: Lang): string {
  return (type === "friends" && FRIENDS_VOICE[lang]) || HOST_VOICE[lang];
}
