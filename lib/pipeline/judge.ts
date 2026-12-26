import { decide, type Answer } from "@/lib/sarvam";

export const CATEGORIES = {
  news: "Real news about their life: a milestone, an achievement, a big change, a trip.",
  daily: "An ordinary update about their day: what they did, ate, saw.",
  plan: "A plan, an invitation, a reminder or a request for the group.",
  feeling: "Mostly about how they feel: gratitude, missing someone, worry, pride.",
  fun: "A joke, a funny story or friendly teasing.",
} as const;
export type Category = keyof typeof CATEGORIES;

/** A team's notes are sorted the way a stand-up is. */
export const TEAM_CATEGORIES = {
  done: "Something they finished.",
  doing: "Something they are working on now or will do next.",
  blocked: "Something that is stuck, or that they need help with.",
  decision: "Something that needs someone to decide or approve.",
} as const;

const LEVELS = [
  "Small talk or a greeting with nothing new in it.",
  "An ordinary update about the day.",
  "Something a little out of the ordinary that the group would enjoy hearing.",
  "Real news that the group would want to hear today.",
  "Big news or a milestone the group will talk about.",
];

/**
 * A note is kept out when Prism thinks it more likely unfit than fit. Its
 * probabilities are calibrated, and on ten sample notes everyday ones scored
 * 0.79 to 0.96 while abuse, explicit content and a card number read aloud
 * scored 0.08 to 0.36, so 0.5 sits in the empty middle (decision D24).
 */
export const UNSAFE_BELOW = 0.5;

export type Judgement = {
  safeToAir: boolean;
  category: string;
  /** 0 (small talk) to 100 (big news). */
  score: number;
};

/** Used when Prism cannot be reached: the note airs, ranked in the middle. */
export const NEUTRAL: Judgement = { safeToAir: true, category: "daily", score: 50 };

export function toJudgement(
  answers: Record<"safe" | "category" | "newsworthy", Answer>,
  options: Record<string, string> = CATEGORIES,
): Judgement {
  const { safe, category, newsworthy } = answers;
  return {
    safeToAir: safe.type === "noul" ? safe.noul >= UNSAFE_BELOW : true,
    category:
      category.type === "choice" && category.choice in options
        ? category.choice
        : Object.keys(options)[1]!,
    score:
      newsworthy.type === "score"
        ? Math.round((Math.min(Math.max(newsworthy.score, 0), LEVELS.length - 1) / (LEVELS.length - 1)) * 100)
        : 50,
  };
}

/**
 * Three questions about one note, in one Prism request: may it be played to
 * the group, what kind of note is it, and how newsworthy is it. Prism sees
 * the English gist (it is more confident in English) and the original words
 * (a summary can smooth over exactly what makes a note unsafe).
 */
export async function judgeNote(
  input: { gistEn: string; transcript: string; team?: boolean },
  ref: string,
): Promise<Judgement> {
  const options: Record<string, string> = input.team ? TEAM_CATEGORIES : CATEGORIES;
  const answers = await decide(
    { summary_in_english: input.gistEn, original_words: input.transcript },
    {
      safe: {
        type: "noul",
        instructions:
          "This is a voice note a person recorded for a private group of family, friends or colleagues. Is it fine to play it to the whole group?",
        criteria: {
          true: "An everyday personal update, news, plan, feeling or joke. Bad news, disagreement, complaints and mild swearing are all fine.",
          false:
            "It contains abuse or slurs aimed at someone, a threat, sexual content, or a secret read aloud such as a one-time password, a PIN, a password or bank or card details.",
        },
      },
      category: {
        type: "choice",
        instructions: "What kind of voice note is this?",
        criteria: { ...options },
      },
      newsworthy: {
        type: "score",
        instructions: "How much would the rest of the group want to hear this today?",
        criteria: LEVELS,
      },
    },
    { ref },
    () => ({
      safe: { type: "noul", noul: 0.97 },
      category: { type: "choice", choice: Object.keys(options)[1]!, confidence: 0.6, probabilities: {} },
      newsworthy: { type: "score", score: 2, confidence: 0.5, probabilities: {} },
    }),
  );
  return toJudgement(answers, options);
}
