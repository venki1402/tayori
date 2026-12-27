/* eslint-disable @typescript-eslint/no-explicit-any -- a script reading loosely shaped rows */
// Seeds the three demo groups behind "Hear a demo" on the home page: family,
// friends and team, each with three finished shows and a few notes waiting
// for the next one. What they say is in scripts/demo-content.ts.
//
// The groups made here are templates. Nobody visits them; each visitor gets
// a private copy (lib/server/demo.ts). So the dates below never need to be
// recent, and they are old on purpose: the schedule only looks back three
// days, and must never build a template's waiting notes.
//
//   Mock (default, free, tones instead of speech, groups keyed "mock-..."):
//     pnpm dlx tsx scripts/seed-demo.ts
//   Live (THIS SPENDS CREDITS, about ₹72; prints its estimate first):
//     ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/seed-demo.ts --live [--max-inr=90] [--cap=150]
//   A note Prism withheld, or Saaras heard as another language, stops its
//   group before any show is paid for. Change its text in demo-content.ts
//   and add --redo-notes: only the notes with a problem are made again.
//   Remove what a mock run made, or with --live what a live run made:
//     pnpm dlx tsx scripts/seed-demo.ts --delete [--live] [--yes]
//
// Safe to run twice. People and groups have fixed ids and keys, a note is
// skipped if that person already has one for that day, a show is skipped
// if it is ready in every language it should have, and spoken notes come
// from the speech cache. A run that stopped half way carries on where it
// stopped. A template is offered on the home page only once it is complete.
//
// --max-inr stops the run when it has spent that much. --cap sets the daily
// cap for this run only (the site's own cap is set on Vercel; both count
// the same usage_log, so a live seed uses up part of the site's day).
import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { DEMO_GROUPS, type Day, type DemoGroup } from "./demo-content";

process.loadEnvFile(".env.local");
const flags = process.argv.slice(2);
const has = (flag: string) => flags.includes(flag);
const option = (name: string) => flags.find((f) => f.startsWith(`--${name}=`))?.split("=")[1];

const LIVE = has("--live");
const DELETE = has("--delete");
process.env.SARVAM_MOCK = LIVE && !DELETE ? "0" : "1";
if (option("cap")) process.env.SARVAM_DAILY_CAP_INR = option("cap");
const MAX_INR = Number(option("max-inr") ?? 90);
const REDO_NOTES = has("--redo-notes");
const PREFIX = LIVE ? "" : "mock-";

// Nothing here may wait for ever. Every request, to Supabase and to Sarvam,
// gets two minutes; every step gets a limit of its own; the run gets 25.
const REQUEST_MS = 120_000;
const plainFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) =>
  plainFetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(REQUEST_MS) });
setTimeout(() => {
  console.error("STOPPED: the run took longer than 25 minutes. Run it again to carry on.");
  process.exit(1);
}, 25 * 60_000).unref();

function within<T>(ms: number, what: string, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took longer than ${ms / 1000} s`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

// Fixed, and far outside the schedule's three-day lookback.
const FIRST_DAY = "2026-01-05";
const TEMPLATE_SCHEDULE = { cutoff_time: "06:00", time_zone: "Asia/Kolkata" };

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function must<T>(what: string, query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

/** The same name always gives the same id, so a second run finds the first run's people. */
function stableId(name: string): string {
  const h = createHash("sha256").update(`tayori-demo:${name}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const memberId = (group: DemoGroup, slug: string) => stableId(`${PREFIX}${group.kind}:${slug}`);
const demoKey = (group: DemoGroup) => `${PREFIX}${group.kind}`;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const dateOf = (day: Day) => addDays(FIRST_DAY, day - 1);

/** What a full live run should cost, from the prices and line lengths seen in usage_log. */
function estimate(): { notes: number; variants: number; inr: number } {
  let inr = 0;
  let notes = 0;
  let variants = 0;
  for (const group of DEMO_GROUPS) {
    for (const note of group.notes) {
      notes++;
      // Bulbul ₹2 per 1,000 characters; Saaras ₹0.49 a minute at about 14 characters a second; gist and Prism.
      inr += (note.text.length / 1000) * 2 + (note.text.length / 14 / 60) * 0.49 + 0.01;
    }
    for (const day of [1, 2, 3] as const) {
      const aired = group.notes.filter((n) => n.day === day).length;
      // A greeting, a sign-off and two host lines per note, plus the script.
      // 160 characters a line: the 96 host lines of 27 Dec averaged 162, and
      // most demo clips are in a language the listener lacks, which gets
      // the longer line that says what was said.
      const perVariant = ((2 + 2 * aired) * 160 * 2) / 1000 + 0.04;
      variants += group.languages[day].length;
      inr += group.languages[day].length * perVariant;
    }
  }
  return { notes, variants, inr };
}

async function spentSince(started: string): Promise<number> {
  const rows = await must("usage_log read", admin.from("usage_log").select("cost_inr").gte("created_at", started).limit(5000));
  return (rows ?? []).reduce((sum, r) => sum + Number(r.cost_inr), 0);
}

async function removeFiles(paths: string[]): Promise<void> {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage.from("audio").remove(paths.slice(i, i + 100));
    if (error) throw new Error(`file removal: ${error.message}`);
  }
}

// ---------------------------------------------------------------- delete

async function deleteDemo(): Promise<void> {
  const keys = DEMO_GROUPS.map(demoKey);
  const templates = (await must("templates read", admin.from("groups").select("id, demo_key").in("demo_key", keys))) ?? [];
  const templateIds = templates.map((g) => g.id as string);
  const copies = templateIds.length
    ? ((await must("copies read", admin.from("groups").select("id").in("demo_source", templateIds))) ?? [])
    : [];
  const groupIds = [...templateIds, ...copies.map((g) => g.id as string)];

  // Only originals own files: a copied note points at its original's audio.
  const paths: string[] = [];
  for (let i = 0; i < groupIds.length; i += 50) {
    const batch = groupIds.slice(i, i + 50);
    const notes = (await must("notes read", admin.from("notes").select("audio_path, clip_path").in("group_id", batch).is("copied_from", null).limit(5000))) ?? [];
    const mp3s = (await must("variants read", admin.from("episode_variants").select("mp3_path, episodes!inner(group_id)").in("episodes.group_id", batch).not("mp3_path", "is", null).limit(5000))) ?? [];
    paths.push(...(notes.flatMap((n) => [n.audio_path, n.clip_path]).filter(Boolean) as string[]));
    paths.push(...(mp3s.map((v) => v.mp3_path).filter(Boolean) as string[]));
  }
  const people = DEMO_GROUPS.flatMap((g) => g.members.map((m) => memberId(g, m.slug)));

  console.log(`${LIVE ? "LIVE" : "mock"} demo data: ${templates.length} template groups, ${copies.length} visitor copies, ${paths.length} audio files, up to ${people.length} seeded people.`);
  console.log("Kept: the speech cache (so seeding again is cheap) and usage_log. No Sarvam call is made.");
  if (!has("--yes")) {
    console.log("Nothing deleted. Add --yes to delete.");
    return;
  }
  await removeFiles(paths);
  // Copies, and every row in them, go with their template.
  if (templateIds.length) await must("groups delete", admin.from("groups").delete().in("id", templateIds));
  let removed = 0;
  for (const id of people) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (!error) removed++;
  }
  console.log(`Deleted. ${removed} seeded people removed.`);
}

// ------------------------------------------------------------------ seed

async function seedGroup(group: DemoGroup, lib: Lib, guard: () => Promise<void>): Promise<string[]> {
  const problems: string[] = [];
  const key = demoKey(group);
  const say = (line: string) => console.log(`[${key}] ${line}`);

  // People. A fixed id, so they are found again instead of made again.
  for (const m of group.members) {
    const id = memberId(group, m.slug);
    const found = await admin.auth.admin.getUserById(id);
    if (!found.data?.user) {
      const made = await admin.auth.admin.createUser({
        id,
        email: `tayori-demo+${key}-${m.slug}@example.com`,
        password: randomUUID(),
        email_confirm: true,
      });
      if (made.error) throw new Error(`person ${m.slug}: ${made.error.message}`);
    }
    await must("profile", admin.from("profiles").upsert({ id, display_name: m.name, speak_lang: m.lang, listen_lang: m.lang }));
  }

  // The group, found by its key.
  const owner = memberId(group, group.members[0]!.slug);
  let row = await must("group read", admin.from("groups").select("id, settings").eq("demo_key", key).maybeSingle());
  if (!row) {
    row = await must(
      "group insert",
      admin
        .from("groups")
        .insert({ name: group.name, type: group.kind, demo_key: key, give_to_get: false, created_by: owner, ...TEMPLATE_SCHEDULE })
        .select("id, settings")
        .single(),
    );
    say("group created");
  }
  const groupId = row!.id as string;
  // Members for a month already: the host only misses people who have been around a day.
  const joinedAt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await must(
    "memberships",
    admin.from("memberships").upsert(
      group.members.map((m, i) => ({ group_id: groupId, user_id: memberId(group, m.slug), role: i === 0 ? "owner" : "member", joined_at: joinedAt })),
      { onConflict: "group_id,user_id", ignoreDuplicates: true },
    ),
  );
  await must(
    "questions",
    admin.from("daily_prompts").upsert(
      group.questions.map((question, i) => ({ group_id: groupId, show_date: dateOf((i + 1) as Day), question })),
      { onConflict: "group_id,show_date" },
    ),
  );

  // Notes, in the order they were sent, so a reply finds what it answers.
  const noteIds = new Map<string, string>();
  for (const note of [...group.notes].sort((a, b) => a.day - b.day)) {
    const member = group.members.find((m) => m.slug === note.who)!;
    const userId = memberId(group, member.slug);
    const showDate = dateOf(note.day);
    const label = `${member.name}, day ${note.day}`;
    const existing = (await must("notes read", admin.from("notes").select("id, status, audio_path, clip_path, language, safe_to_air").eq("group_id", groupId).eq("user_id", userId).eq("show_date", showDate))) ?? [];
    // What is wrong with a finished note, if anything. Checked on every
    // run, so a second run cannot build shows on a note the first run flagged.
    const wrong = (n: { language: unknown; safe_to_air: unknown }): string | null =>
      n.safe_to_air === false
        ? `${key}: ${label} was withheld by Prism and would not air`
        : LIVE && n.language !== member.lang
          ? `${key}: ${label} was heard as ${n.language}, not ${member.lang}`
          : null;
    const done = existing.find((n) => n.status === "transcribed");
    const fault = done ? wrong(done) : null;
    if (done && !(fault && REDO_NOTES)) {
      noteIds.set(`${note.who}:${note.day}`, done.id as string);
      if (fault) problems.push(fault);
      continue;
    }
    // A note that stopped half way, or one being redone, is cleared out and made again.
    if (existing.length) {
      await removeFiles(existing.flatMap((n) => [n.audio_path, n.clip_path]).filter(Boolean) as string[]);
      await must("notes delete", admin.from("notes").delete().in("id", existing.map((n) => n.id)));
    }
    await guard();
    const spoken = await within(
      150_000,
      `speaking ${label}`,
      lib.speak(
        { text: note.text, language: member.lang, voice: member.voice },
        { ref: `seed:${key}:note:${note.who}:${note.day}` },
        (text) => lib.tone(Math.min(12, Math.max(5, text.length / 15))),
      ),
    );
    const file = await admin.storage.from("audio").download(spoken.audioPath);
    if (file.error || !file.data) throw new Error(`audio download for ${label}: ${file.error?.message}`);
    const replyTo = note.replyTo ? noteIds.get(`${note.replyTo.who}:${note.replyTo.day}`) : undefined;
    if (note.replyTo && !replyTo) throw new Error(`${label} answers a note that does not exist`);
    const result = await within(
      180_000,
      `processing ${label}`,
      lib.processNote({
        groupId,
        userId,
        showDate,
        language: member.lang,
        team: group.kind === "team",
        replyToNoteId: replyTo ?? null,
        audio: new Uint8Array(await file.data.arrayBuffer()),
      }),
    );
    noteIds.set(`${note.who}:${note.day}`, result.noteId);
    const saved = await must("note read", admin.from("notes").select("language, safe_to_air, score, category, gist_en").eq("id", result.noteId).single());
    say(`note ${label}: heard ${saved!.language}, score ${saved!.score}, ${saved!.category}, clip ${result.clipSec.toFixed(1)} s${spoken.cached ? ", audio from cache" : ""} | ${saved!.gist_en}`);
    const madeWrong = wrong(saved!);
    if (madeWrong) problems.push(madeWrong);
  }

  // A show built on a bad note has to be paid for again once the note is
  // fixed, because a new script misses the speech cache. So no show is
  // built for this group until every note is right.
  if (problems.length) {
    await must("ready flag", admin.from("groups").update({ settings: { ...(row!.settings as object), demo_ready: false } }).eq("id", groupId));
    say("STOPPED before its shows: fix the notes listed below, then run again with --redo-notes");
    return problems;
  }

  // Shows, oldest first, so each one's streak builds on the one before.
  for (const day of [1, 2, 3] as const) {
    const showDate = dateOf(day);
    const wanted = group.languages[day];
    const episode = await must("episode read", admin.from("episodes").select("id, status, build_count, episode_variants(language)").eq("group_id", groupId).eq("show_date", showDate).maybeSingle());
    const have = ((episode?.episode_variants as any[]) ?? []).map((v) => v.language as string);
    const missing = wanted.filter((lang) => !have.includes(lang));
    if (episode?.status === "ready" && missing.length === 0) continue;
    await guard();
    // The app allows a show four builds, to bound what an owner can spend.
    // Carrying on here is not a remake, and --max-inr bounds this script, so
    // a template's count starts again: otherwise a show that stopped half
    // way a few times would answer "limit" for good.
    if (episode && Number(episode.build_count) > 0) {
      await must("build count", admin.from("episodes").update({ build_count: 0 }).eq("id", episode.id));
    }
    const started = Date.now();
    // Only the languages that are missing are made, and so paid for.
    const result = await within(
      600_000,
      `building day ${day}`,
      lib.buildEpisode(groupId, showDate, missing.length ? missing : wanted, { force: episode?.status === "ready" }),
    );
    say(`show day ${day}: ${result.status} in ${missing.join(", ")} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
    if (result.status !== "ready") problems.push(`${key}: show for day ${day} came back "${result.status}"`);
  }

  // Check what a visitor will get, then offer it on the home page.
  const shows = (await must("shows read", admin.from("episodes").select("show_date, status, streak, summary, episode_variants(language, manifest)").eq("group_id", groupId).order("show_date"))) ?? [];
  for (const day of [1, 2, 3] as const) {
    const show = shows.find((s) => s.show_date === dateOf(day));
    const variants = ((show?.episode_variants as any[]) ?? []) as { language: string; manifest: { segments: any[] } }[];
    const lacking = group.languages[day].filter((lang) => !variants.some((v) => v.language === lang));
    if (show?.status !== "ready" || lacking.length) {
      problems.push(`${key}: day ${day} is not ready in ${lacking.join(", ") || "any language"}`);
      continue;
    }
    for (const v of variants) {
      const clips = v.manifest.segments.filter((s) => s.type === "clip").length;
      const aired = group.notes.filter((n) => n.day === day).length;
      if (clips !== aired) problems.push(`${key}: day ${day} in ${v.language} plays ${clips} clips, expected ${aired}`);
    }
    if (LIVE) {
      // One host line per language is downloaded and measured: it must not be silence.
      for (const v of variants) {
        const first = v.manifest.segments.find((s) => s.type === "host");
        const audio = await admin.storage.from("audio").download(first.audio);
        const loud = audio.data ? await lib.meanVolumeDb(new Uint8Array(await audio.data.arrayBuffer())) : -99;
        if (loud < -50) problems.push(`${key}: day ${day} in ${v.language} starts with silence`);
      }
    }
    say(`day ${day} ready: ${variants.map((v) => v.language).join(", ")}; streak ${show.streak}${show.summary ? "; summary written" : ""}`);
  }
  const waiting = (await must("waiting read", admin.from("notes").select("id", { count: "exact" }).eq("group_id", groupId).eq("show_date", dateOf(4)).eq("status", "transcribed"))) ?? [];
  say(`${waiting.length} notes waiting for the visitor's show`);
  if (waiting.length !== group.notes.filter((n) => n.day === 4).length) problems.push(`${key}: waiting notes are incomplete`);

  const ready = problems.length === 0;
  await must("ready flag", admin.from("groups").update({ settings: { ...(row!.settings as object), demo_ready: ready } }).eq("id", groupId));
  say(ready ? "COMPLETE: offered on the home page" : "NOT complete: not offered on the home page");
  return problems;
}

type Lib = {
  speak: typeof import("@/lib/sarvam").speak;
  processNote: typeof import("@/lib/pipeline/note").processNote;
  buildEpisode: typeof import("@/lib/pipeline/episode").buildEpisode;
  tone: typeof import("@/lib/audio/ffmpeg").tone;
  meanVolumeDb: typeof import("@/lib/audio/ffmpeg").meanVolumeDb;
};

async function main(): Promise<void> {
  if (DELETE) return deleteDemo();

  const plan = estimate();
  console.log(`${LIVE ? "LIVE" : "MOCK"} seed: ${DEMO_GROUPS.length} groups, ${plan.notes} notes, ${plan.variants} shows-in-a-language.`);
  console.log(`A full live run is estimated at ₹${plan.inr.toFixed(0)}; it stops at ₹${MAX_INR}. A rerun pays only for what is missing.`);
  if (LIVE && process.env.ALLOW_LIVE_SPEND !== "1") {
    throw new Error("Set ALLOW_LIVE_SPEND=1 to run live. This spends credits.");
  }

  const { speak } = await import("@/lib/sarvam");
  const { processNote } = await import("@/lib/pipeline/note");
  const { buildEpisode } = await import("@/lib/pipeline/episode");
  const { tone, meanVolumeDb } = await import("@/lib/audio/ffmpeg");
  const lib: Lib = { speak, processNote, buildEpisode, tone, meanVolumeDb };

  const started = new Date().toISOString();
  // Checked before every paid step. One pass, no retries: a failure stops
  // the run, and running it again carries on from there.
  const guard = async () => {
    if (!LIVE) return;
    const spent = await spentSince(started);
    if (spent >= MAX_INR) throw new Error(`this run has spent ₹${spent.toFixed(2)}, the limit is ₹${MAX_INR}`);
  };

  const problems: string[] = [];
  for (const group of DEMO_GROUPS) problems.push(...(await seedGroup(group, lib, guard)));

  console.log(LIVE ? `SPENT ₹${(await spentSince(started)).toFixed(2)} in this run.` : "Mock run: nothing spent.");
  if (problems.length) {
    console.log(`PROBLEMS (${problems.length}):\n- ${problems.join("\n- ")}`);
    process.exitCode = 1;
  } else {
    console.log("All three demo groups are complete.");
  }
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (err: unknown) => {
    console.error(`FAILED: ${err instanceof Error ? err.message : "unknown error"}`);
    console.error("Nothing is lost. Run the same command again to carry on.");
    process.exit(1);
  },
);
