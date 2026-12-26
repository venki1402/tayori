import type { GroupType } from "@/lib/pipeline/persona";

/**
 * Questions of the day, written by hand. One is picked per group per show.
 * Curated rather than generated so that nothing awkward is ever asked about
 * a family's private news (decision D24).
 */
export const QUESTIONS: Record<GroupType, string[]> = {
  family: [
    "What made you smile today?",
    "What did you eat today that you would recommend?",
    "Who did you think about today, and why?",
    "What is one small thing that went well today?",
    "What are you looking forward to this week?",
    "What did you learn today that surprised you?",
    "What was the best part of your day?",
    "What is something you want the family to know today?",
    "What made today different from yesterday?",
    "Who helped you today?",
    "What are you grateful for today?",
    "What is the weather like where you are, and how was your day in it?",
  ],
  friends: [
    "What is the funniest thing that happened to you today?",
    "What did you waste time on today?",
    "What is one thing you are proud of this week?",
    "What are you watching or listening to right now?",
    "What is your plan for the weekend?",
    "What annoyed you today?",
    "What is the best thing you ate this week?",
    "What is something you want to brag about?",
    "What did you almost do today but did not?",
    "Who in this group owes you a treat, and why?",
    "What made you laugh today?",
    "What is one thing you are avoiding right now?",
  ],
  team: [
    "What did you finish today?",
    "What are you working on next?",
    "Is anything blocking you?",
    "What went better than expected today?",
    "What did you learn today that the team should know?",
    "Who helped you today?",
    "What is one thing we should do differently this week?",
    "What are you most looking forward to shipping?",
    "What took longer than it should have today?",
    "What is one win from today, however small?",
  ],
};

/** The same group and show date always get the same question. */
export function pickQuestion(type: GroupType, groupId: string, showDate: string): string {
  const list = QUESTIONS[type];
  let hash = 0;
  for (const ch of `${groupId}|${showDate}`) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return list[hash % list.length]!;
}
