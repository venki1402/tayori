export type ScriptSegment =
  | { type: "host"; text: string }
  | { type: "clip"; note: string };

export const SCRIPT_MAX_HOST_CHARS = 1500;
export const HOST_PART_MAX_CHARS = 300;

/**
 * JSON Schema given to Sarvam 105B for the host script. The model fills in
 * named parts; the order they air in is decided by assemble() below, not by
 * the model. Asking for a free list of segments let it drop introductions
 * and read internal labels aloud.
 */
export const SCRIPT_SCHEMA = {
  name: "host_script",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["greeting", "notes", "signoff"],
    properties: {
      greeting: { type: "string", description: "Opening line of the show." },
      notes: {
        type: "array",
        description: "One entry per note, in exactly the order the notes were given.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["intro", "after"],
          properties: {
            intro: { type: "string", description: "Spoken before the clip plays." },
            after: { type: "string", description: "Spoken after the clip plays." },
          },
        },
      },
      signoff: { type: "string", description: "Closing line of the show." },
    },
  },
};

type Raw = {
  greeting?: unknown;
  signoff?: unknown;
  notes?: { intro?: unknown; after?: unknown }[];
};

// Signs that the model wrote its instructions into a spoken line: a note key
// such as n1, our internal label, or JSON punctuation. Ordinary punctuation
// and ordinary words such as "clip" are fine.
const LEAKS = /\bn\d+\b|\bjson\b|listeners understand|[{}[\]]/i;

function part(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || text.length > HOST_PART_MAX_CHARS || LEAKS.test(text)) return null;
  return text;
}

/**
 * Checks a script before any speech is paid for, and lays it out in airing
 * order: greeting + first intro, clip, reaction + next intro, clip, ...,
 * last reaction + sign-off. Returns a reason if it cannot be used.
 */
export function validateScript(
  raw: unknown,
  noteKeys: string[],
): { ok: true; segments: ScriptSegment[] } | { ok: false; reason: string } {
  const script = raw as Raw | null;
  const greeting = part(script?.greeting);
  const signoff = part(script?.signoff);
  if (!greeting) return { ok: false, reason: "bad greeting" };
  if (!signoff) return { ok: false, reason: "bad signoff" };
  if (!Array.isArray(script?.notes)) return { ok: false, reason: "no notes" };

  // Entries are matched to notes by position. Asking the model to echo a
  // key failed: writing in Telugu, it wrote the key in Telugu script too.
  if (script.notes.length !== noteKeys.length) {
    return { ok: false, reason: `expected ${noteKeys.length} notes, got ${script.notes.length}` };
  }
  const parts = new Map<string, { intro: string; after: string }>();
  for (const [i, entry] of script.notes.entries()) {
    const key = noteKeys[i]!;
    const intro = part(entry?.intro);
    const after = part(entry?.after);
    if (!intro) return { ok: false, reason: `bad intro for ${key}` };
    if (!after) return { ok: false, reason: `bad reaction for ${key}` };
    parts.set(key, { intro, after });
  }

  const segments: ScriptSegment[] = [];
  let carry = greeting;
  for (const key of noteKeys) {
    const { intro, after } = parts.get(key)!;
    segments.push({ type: "host", text: `${carry} ${intro}` });
    segments.push({ type: "clip", note: key });
    carry = after;
  }
  segments.push({ type: "host", text: `${carry} ${signoff}` });

  const hostChars = segments.reduce((n, s) => n + (s.type === "host" ? s.text.length : 0), 0);
  if (hostChars > SCRIPT_MAX_HOST_CHARS) return { ok: false, reason: "host speech too long" };
  return { ok: true, segments };
}
