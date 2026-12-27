/* eslint-disable @typescript-eslint/no-explicit-any -- a test script reading loosely shaped JSON from the site */
// LIVE check of all 11 languages on a deployed Tayori. THIS SPENDS CREDITS
// (about ₹18). For each language: a spoken note goes in (speak-in), and a
// show comes out with the host in that language, plus clip text and the
// interface dictionary (listen-in). Writes the results to docs/languages.md.
// Both groups it creates are deleted afterwards.
//
//   ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/e2e-live-languages.ts https://your-site
process.loadEnvFile(".env.local");
process.env.SARVAM_MOCK = "0";
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const SCRIPT: Record<string, RegExp> = {
  "hi-IN": /[ऀ-ॿ]/, "mr-IN": /[ऀ-ॿ]/, "bn-IN": /[ঀ-৿]/, "pa-IN": /[਀-੿]/,
  "gu-IN": /[઀-૿]/, "od-IN": /[଀-୿]/, "ta-IN": /[஀-௿]/, "te-IN": /[ఀ-౿]/,
  "kn-IN": /[ಀ-೿]/, "ml-IN": /[ഀ-ൿ]/, "en-IN": /[a-z]/i,
};

// Nothing here may wait for ever: an earlier run hung on a request that never answered.
const plainFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) => plainFetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(120_000) });

async function main() {
  if (process.env.ALLOW_LIVE_SPEND !== "1") throw new Error("Set ALLOW_LIVE_SPEND=1 to run. This spends credits.");
  const base = process.argv[2]!;
  const { speak, translate } = await import("@/lib/sarvam");
  const { meanVolumeDb } = await import("@/lib/audio/ffmpeg");
  const { LANGUAGES } = await import("@/lib/languages");
  const { HOST_VOICE, LANGUAGE_NAME_EN } = await import("@/lib/voices");
  const { en } = await import("@/lib/i18n/en");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  if ((await (await fetch(`${base}/api/health`)).json()).sarvamMock !== false) throw new Error("The site is in mock mode.");

  const started = new Date().toISOString();
  const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const users: string[] = [];
  const groups: string[] = [];
  const langs = LANGUAGES.map((l) => l.code);
  const row: Record<string, Record<string, string>> = Object.fromEntries(langs.map((l) => [l, {}]));
  const yes = (ok: boolean) => (ok ? "yes" : "NO");

  async function member(name: string) {
    const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const signed = await client.auth.signInAnonymously();
    if (signed.error) throw new Error(`anonymous sign-in: ${signed.error.message}`);
    users.push(signed.data.user!.id);
    const token = signed.data.session!.access_token;
    const call = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`${base}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
      return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
    };
    const setLang = (lang: string) => call("/api/profile", json({ name, speakLang: lang, listenLang: lang }));
    await setLang("en-IN");
    return Object.assign(call, { id: signed.data.user!.id, setLang });
  }
  async function group(name: string, owner: any, others: any[]) {
    const g = await admin.from("groups").insert({ name, type: "family", created_by: owner.id, give_to_get: false }).select("id, invite_code").single();
    groups.push(g.data!.id);
    await admin.from("memberships").insert({ group_id: g.data!.id, user_id: owner.id, role: "owner" });
    for (const o of others) await o("/api/groups/join", json({ code: g.data!.invite_code }));
    return g.data!.id as string;
  }

  try {
    const [a, b, c] = [await member("Asha"), await member("Ben"), await member("Chitra")];
    const speakGroup = await group("Speak-in check", a, [b, c]);
    const listenGroup = await group("Listen-in check", a, [b, c]);

    // ---- Speak in: one spoken note per language through the real pipeline.
    const english = "Today I cooked lunch for the whole family and everyone liked it. Tomorrow morning we are all going to the temple together.";
    const audioByLang: Record<string, Uint8Array> = {};
    for (const [i, lang] of langs.entries()) {
      const who = [a, b, c][i % 3]!;
      try {
        const text = lang === "en-IN" ? english : await translate({ text: english, from: "en-IN", to: lang as any, mode: "formal" }, { ref: `e2e-lang:text:${lang}` });
        const spoken = await speak({ text, language: lang as any, voice: HOST_VOICE[lang as keyof typeof HOST_VOICE] }, { ref: `e2e-lang:note:${lang}` });
        const file = await admin.storage.from("audio").download(spoken.audioPath);
        audioByLang[lang] = new Uint8Array(await file.data!.arrayBuffer());
        await who.setLang(lang);
        const form = new FormData();
        form.append("audio", new Blob([audioByLang[lang]! as BlobPart], { type: "audio/mpeg" }), "note.mp3");
        const sent = await who(`/api/groups/${speakGroup}/notes`, { method: "POST", body: form });
        const note = (await admin.from("notes").select("language, transcript, words, gist_en, score, clip_path").eq("group_id", speakGroup).order("created_at", { ascending: false }).limit(1)).data![0]!;
        const words = (note.words as any[]) ?? [];
        row[lang]!.heard = yes(sent.status === 200 && note.language === lang && SCRIPT[lang]!.test(note.transcript ?? ""));
        row[lang]!.timed = `${words.filter((w) => w.start !== null).length}/${words.length}`;
        row[lang]!.gist = yes(/[a-z]/i.test(note.gist_en ?? "") && note.score !== null && !!note.clip_path);
        console.log(`speak ${lang}: ${sent.status} heard=${note.language} words=${row[lang]!.timed} score=${note.score} | ${note.gist_en}`);
      } catch (err: any) {
        row[lang]!.heard = "NO";
        console.log(`speak ${lang}: FAILED ${err?.message}`);
      }
    }

    // ---- Listen in: one show of two notes, remade in batches of three languages.
    for (const [who, lang] of [[a, "te-IN"], [b, "en-IN"]] as const) {
      await who.setLang(lang);
      const form = new FormData();
      form.append("audio", new Blob([audioByLang[lang]! as BlobPart], { type: "audio/mpeg" }), "note.mp3");
      await who(`/api/groups/${listenGroup}/notes`, { method: "POST", body: form });
    }
    let showDate: string | undefined;
    for (let i = 0; i < langs.length; i += 3) {
      const batch = langs.slice(i, i + 3);
      const people = [a, b, c].slice(0, batch.length);
      for (const [j, lang] of batch.entries()) await people[j]!.setLang(lang);
      // A member whose language is not in this batch would add a fourth.
      for (const extra of [a, b, c].slice(batch.length)) await extra.setLang(batch[0]!);
      const t = Date.now();
      const built = await a(`/api/groups/${listenGroup}/build`, json(showDate ? { date: showDate } : {}));
      showDate ??= built.body.showDate;
      console.log(`build ${batch.join(", ")}: ${JSON.stringify(built.body)} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
      for (const [j, lang] of batch.entries()) {
        try {
          const show = (await people[j]!(`/api/groups/${listenGroup}/show`)).body.show;
          const host = show.segments.filter((s: any) => s.type === "host");
          const inScript = show.lang === lang && host.length > 0 && host.every((s: any) => SCRIPT[lang]!.test(s.text));
          const audio = new Uint8Array(await (await fetch(host[0].url)).arrayBuffer());
          row[lang]!.host = yes(inScript);
          row[lang]!.audible = yes((await meanVolumeDb(audio)) > -50);
          // A clip in another language, read in this one.
          const clip = show.segments.find((s: any) => s.type === "clip" && s.speaker === (lang === "te-IN" ? "Ben" : "Asha"));
          const read = await people[j]!(`/api/groups/${listenGroup}/notes/${clip.noteId}/text`);
          row[lang]!.clipText = yes(read.status === 200 && SCRIPT[lang]!.test(read.body.text ?? ""));
          const question = (await people[j]!(`/api/groups/${listenGroup}`)).body.openShow.question;
          row[lang]!.question = yes(SCRIPT[lang]!.test(question ?? ""));
          console.log(`listen ${lang}: host=${row[lang]!.host} audible=${row[lang]!.audible} clip=${row[lang]!.clipText} | ${host[0].text.slice(0, 70)}`);
        } catch (err: any) {
          row[lang]!.host = "NO";
          console.log(`listen ${lang}: FAILED ${err?.message}`);
        }
      }
    }

    const total = Object.keys(en).length;
    for (const lang of langs) {
      const n = lang === "en-IN" ? total : Object.keys(JSON.parse(readFileSync(`lib/i18n/locales/${lang}.json`, "utf8"))).length;
      row[lang]!.ui = `${n}/${total}`;
    }
    const spend = await admin.from("usage_log").select("cost_inr").gt("created_at", started);
    const cost = (spend.data ?? []).reduce((n, r) => n + Number(r.cost_inr), 0);

    const head = "| Language | Code | Spoken note understood | Words timed | Gist, score and clip | Host in this language | Host audio | Clip text | Question | Interface lines |";
    const lines = langs.map((l) => {
      const r = row[l]!;
      return `| ${LANGUAGE_NAME_EN[l as keyof typeof LANGUAGE_NAME_EN]} | \`${l}\` | ${r.heard ?? "-"} | ${r.timed ?? "-"} | ${r.gist ?? "-"} | ${r.host ?? "-"} | ${r.audible ?? "-"} | ${r.clipText ?? "-"} | ${r.question ?? "-"} | ${r.ui} |`;
    });
    const doc = `# Language check

Run on ${new Date().toISOString().slice(0, 10)} against ${base} by \`scripts/e2e-live-languages.ts\`.
Cost of the run: ₹${cost.toFixed(2)}.

Each row is one language taken through the live site:

- **Spoken note understood**: Bulbul spoke a note in the language, it was sent as a member, and Saaras returned that language with a transcript in its script.
- **Words timed**: words Saaras gave a start and end time for.
- **Gist, score and clip**: Sarvam 105B wrote an English gist, Prism scored it, and a clip was cut.
- **Host in this language**: a show was built for a member listening in the language, and every host line is in its script.
- **Host audio**: the first host line downloads and is not silent.
- **Clip text**: a clip in another language was read back in this one through Mayura.
- **Question**: the question of the day is shown in the language.
- **Interface lines**: lines of the interface dictionary present for the language.

What this does not show: whether the wording or the voices are good. Nobody who speaks most of these languages has listened yet.

${head}
|${" --- |".repeat(10)}
${lines.join("\n")}
`;
    await writeFile("docs/languages.md", doc);
    console.log(lines.join("\n"));
    console.log(`SPEND ₹${cost.toFixed(2)}`);
  } catch (err: any) {
    console.log("FAILED threw:", err?.message);
  } finally {
    for (const id of groups) {
      const notes = await admin.from("notes").select("audio_path, clip_path").eq("group_id", id);
      const paths = (notes.data ?? []).flatMap((n) => [n.audio_path, n.clip_path]).filter(Boolean) as string[];
      if (paths.length) await admin.storage.from("audio").remove(paths);
      await admin.from("groups").delete().eq("id", id);
    }
    for (const id of users) await admin.auth.admin.deleteUser(id);
    console.log("cleaned up");
    process.exit(0);
  }
}
main();
