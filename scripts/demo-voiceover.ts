// Speaks the demo video's narration with Bulbul, through the same wrapper
// the app uses, and saves one MP3 per line. LIVE: about ₹3 for the whole
// script the first time; a repeated line comes from the speech cache.
//
//   ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/demo-voiceover.ts <lines.json> <out dir>
//
// lines.json is { "name": "text to speak", ... }.
process.loadEnvFile(".env.local");
process.env.SARVAM_MOCK = "0";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const VOICE = "dev_en_conversational";

async function main() {
  if (process.env.ALLOW_LIVE_SPEND !== "1") throw new Error("Set ALLOW_LIVE_SPEND=1 to run. This spends credits.");
  const [linesFile, out] = process.argv.slice(2) as [string, string];
  const lines = JSON.parse(await readFile(linesFile, "utf8")) as Record<string, string>;
  const { speak } = await import("@/lib/sarvam");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  await mkdir(out, { recursive: true });
  for (const [name, text] of Object.entries(lines)) {
    const spoken = await speak({ text, language: "en-IN", voice: VOICE }, { ref: `demo-video:${name}` });
    const file = await admin.storage.from("audio").download(spoken.audioPath);
    if (!file.data) throw new Error(`could not download ${name}`);
    await writeFile(`${out}/${name}.mp3`, Buffer.from(await file.data.arrayBuffer()));
    console.log(`${name}: ${text.length} characters${spoken.cached ? " (cached)" : ""}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
