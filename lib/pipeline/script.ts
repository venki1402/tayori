export type ScriptSegment =
  | { type: "host"; text: string }
  | { type: "clip"; note: string };

export const SCRIPT_MAX_HOST_CHARS = 1500;
export const HOST_LINE_MAX_CHARS = 400;

/** JSON Schema given to Sarvam 105B for the host script. */
export const SCRIPT_SCHEMA = {
  name: "host_script",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["segments"],
    properties: {
      segments: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["type", "text", "note"],
          properties: {
            type: { type: "string", enum: ["host", "clip"] },
            text: { type: "string", description: "Host line. Empty for a clip." },
            note: { type: "string", description: "Note key such as n1. Empty for a host line." },
          },
        },
      },
    },
  },
};

type Raw = { segments?: { type?: string; text?: string; note?: string }[] };

/**
 * Checks a script before any speech is paid for. Returns the cleaned
 * segments, or a reason it cannot be used.
 */
export function validateScript(
  raw: unknown,
  noteKeys: string[],
): { ok: true; segments: ScriptSegment[] } | { ok: false; reason: string } {
  const list = (raw as Raw | null)?.segments;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: "no segments" };

  const segments: ScriptSegment[] = [];
  const aired: string[] = [];
  let hostChars = 0;
  for (const item of list) {
    if (item?.type === "host") {
      const text = (item.text ?? "").trim();
      if (!text) return { ok: false, reason: "empty host line" };
      if (text.length > HOST_LINE_MAX_CHARS) return { ok: false, reason: "host line too long" };
      hostChars += text.length;
      segments.push({ type: "host", text });
    } else if (item?.type === "clip") {
      const note = (item.note ?? "").trim();
      if (!noteKeys.includes(note)) return { ok: false, reason: `unknown note ${note}` };
      if (aired.includes(note)) return { ok: false, reason: `note ${note} aired twice` };
      if (segments.at(-1)?.type !== "host") {
        return { ok: false, reason: "a clip must follow a host introduction" };
      }
      aired.push(note);
      segments.push({ type: "clip", note });
    } else {
      return { ok: false, reason: "unknown segment type" };
    }
  }
  if (aired.length !== noteKeys.length) return { ok: false, reason: "not every note aired" };
  if (segments[0]?.type !== "host") return { ok: false, reason: "must open with the host" };
  if (segments.at(-1)?.type !== "host") return { ok: false, reason: "must close with the host" };
  if (hostChars > SCRIPT_MAX_HOST_CHARS) return { ok: false, reason: "host speech too long" };
  return { ok: true, segments };
}
