import { chat } from "@/lib/sarvam";

export const SUMMARY_SECTIONS = [
  ["done", "Done"],
  ["doing", "Doing"],
  ["blocked", "Blocked"],
  ["decisions", "Decisions needed"],
] as const;
type Key = (typeof SUMMARY_SECTIONS)[number][0];
export type Summary = Record<Key, string[]>;

const SCHEMA = {
  name: "team_summary",
  schema: {
    type: "object",
    additionalProperties: false,
    required: SUMMARY_SECTIONS.map(([key]) => key),
    properties: Object.fromEntries(
      SUMMARY_SECTIONS.map(([key]) => [key, { type: "array", items: { type: "string" } }]),
    ),
  },
};

const SYSTEM = `You write the written summary of a team's daily voice updates.
You get each person's name and an English summary of what they said.
Sort what was said into four lists: done, doing, blocked, decisions (things that need someone to decide).
Each item is one short line that starts with the person's name and a colon. Use only what was said. Leave a list empty if nothing belongs in it. An update can appear in more than one list if the person said more than one thing.`;

/** Lays the lists out as plain text. Empty lists are left out. */
export function renderSummary(groupName: string, showDate: string, summary: Summary): string {
  const lines = [`${groupName}: update for ${showDate}`];
  for (const [key, title] of SUMMARY_SECTIONS) {
    const items = (summary[key] ?? []).map((i) => i.trim()).filter(Boolean).slice(0, 8);
    if (items.length) lines.push("", `${title}`, ...items.map((i) => `• ${i.slice(0, 200)}`));
  }
  return lines.join("\n");
}

/** The team summary as text, written by Sarvam 105B from the notes' gists. */
export async function writeSummary(
  group: { name: string; showDate: string },
  notes: { speaker: string; gist_en: string; category: string | null }[],
  ref: string,
): Promise<string> {
  const summary = await chat<Summary>(
    {
      system: SYSTEM,
      user: notes.map((n) => `${n.speaker} (${n.category ?? "update"}): ${n.gist_en}`).join("\n"),
      schema: SCHEMA,
      maxTokens: 700,
      temperature: 0.2,
      mock: () => ({
        done: notes.slice(0, 1).map((n) => `${n.speaker}: ${n.gist_en}`),
        doing: notes.slice(1).map((n) => `${n.speaker}: ${n.gist_en}`),
        blocked: [],
        decisions: [],
      }),
    },
    { ref },
  );
  return renderSummary(group.name, group.showDate, summary);
}
