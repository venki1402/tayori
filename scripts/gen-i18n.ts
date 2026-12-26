// Generates lib/i18n/locales/<lang>.json from lib/i18n/en.ts with Sarvam
// 105B. THIS SPENDS CREDITS (about ₹0.10 per language). Run it after
// changing en.ts; it only translates keys that are missing or whose English
// has changed since the last run (tracked in locales/.source.json).
//
//   ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/gen-i18n.ts [lang ...]
process.loadEnvFile(".env.local");
process.env.SARVAM_MOCK = "0";
import { readFile, writeFile } from "node:fs/promises";

const CHUNK = 28;
const DIR = "lib/i18n/locales";

async function main() {
  if (process.env.ALLOW_LIVE_SPEND !== "1") throw new Error("Set ALLOW_LIVE_SPEND=1 to run. This spends credits.");
  const { chat } = await import("@/lib/sarvam");
  const { en } = await import("@/lib/i18n/en");
  const { LANGUAGES } = await import("@/lib/languages");
  const { LANGUAGE_NAME_EN } = await import("@/lib/voices");
  const source = en as Record<string, string>;
  const wanted = process.argv.slice(2);
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");
  const previous: Record<string, string> = JSON.parse(await readFile(`${DIR}/.source.json`, "utf8").catch(() => "{}"));

  for (const { code } of LANGUAGES) {
    if (code === "en-IN" || (wanted.length && !wanted.includes(code))) continue;
    const path = `${DIR}/${code}.json`;
    const done: Record<string, string> = JSON.parse(await readFile(path, "utf8").catch(() => "{}"));
    const todo = Object.keys(source).filter((k) => !done[k] || previous[k] !== source[k]);
    let failed = 0;
    for (let i = 0; i < todo.length; i += CHUNK) {
      const keys = todo.slice(i, i + CHUNK);
      const input = Object.fromEntries(keys.map((k) => [k, source[k]]));
      // At most two paid attempts per chunk.
      for (let attempt = 1; attempt <= 2; attempt++) {
        let out: Record<string, string> = {};
        try {
          out = await chat<Record<string, string>>(
            {
              system: `You translate the on-screen text of a mobile app from English into ${LANGUAGE_NAME_EN[code]}.
The app is Tayori: a family or group sends short voice notes, and each morning they get a little radio show of them.
Rules:
- Write natural, simple, everyday ${LANGUAGE_NAME_EN[code]} in its own script, the way a well-made phone app would. Button labels stay short.
- Keep every word in {braces} exactly as it is, in a sensible place in the sentence. Never translate or remove them.
- Keep the names Tayori, Slack, Safari and Chrome as they are.
- Return JSON with exactly the same keys as the input, each holding the translation.`,
              user: JSON.stringify(input, null, 1),
              schema: {
                name: "translations",
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: keys,
                  properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])),
                },
              },
              maxTokens: 5000,
              temperature: 0.2,
              mock: () => ({}),
            },
            { ref: `i18n:${code}:${i / CHUNK}:${attempt}` },
          );
        } catch (err) {
          console.log(`  ${code} chunk ${i / CHUNK} attempt ${attempt}: ${(err as Error).message}`);
        }
        const bad = keys.filter(
          (k) => typeof out[k] !== "string" || !out[k]!.trim() || placeholders(out[k]!) !== placeholders(source[k]!),
        );
        for (const k of keys) if (!bad.includes(k)) done[k] = out[k]!.trim();
        if (bad.length === 0) break;
        if (attempt === 2) failed += bad.length;
      }
    }
    // Keys in the same order as en.ts, so diffs are readable.
    const ordered = Object.fromEntries(Object.keys(source).filter((k) => done[k]).map((k) => [k, done[k]]));
    await writeFile(path, JSON.stringify(ordered, null, 2) + "\n");
    console.log(`${code}: ${Object.keys(ordered).length} of ${Object.keys(source).length} lines, ${todo.length} translated now, ${failed} failed (shown in English)`);
  }
  await writeFile(`${DIR}/.source.json`, JSON.stringify(source, null, 2) + "\n");
}
main().catch((e) => { console.error("FAILED", e?.message); process.exit(1); });
