import { tone } from "@/lib/audio/ffmpeg";
import { MAX_BUILDS_PER_SHOW, MAX_LANGS_PER_GROUP } from "@/lib/limits";
import { HOST_VOICE, LANGUAGE_NAME_EN } from "@/lib/voices";
import type { Lang } from "@/lib/languages";
import { SarvamError, chat, speak } from "@/lib/sarvam";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SCRIPT_SCHEMA, validateScript, type ScriptSegment } from "./script";

export type ManifestSegment =
  | { type: "host"; audio: string; text: string }
  | { type: "clip"; note_id: string; audio: string; speaker: string; start: number; end: number };

export type Manifest = { episode_id: string; lang: Lang; segments: ManifestSegment[] };

export type BuildResult =
  | { status: "ready"; reused: boolean; episodeId: string }
  | { status: "empty" | "building" | "limit" };

export type NoteRow = {
  id: string;
  transcript: string;
  gist_en: string;
  /** Language the note was spoken in. */
  language: Lang | null;
  clip_path: string;
  clip_start: number;
  clip_end: number;
  speaker: string;
};

// Chosen by ear over sarvam-105b: its spoken style is more natural (D20).
const SCRIPT_MODEL = "sarvam-105b-conversations" as const;
const SCRIPT_ATTEMPTS = 3;
const STALE_BUILD_MS = 5 * 60 * 1000;

function scriptSystem(language: string, groupName: string): string {
  return `You are the warm, lively host of a short daily radio show for one family, "${groupName}".
Family members sent short voice notes. For each note you speak an introduction, then the note itself is played, then you speak a short line after it.

The notes can be in any Indian language or English. Whatever language a note is in, you speak ${language}.
Write everything in ${language}, in its own script, the way a friendly radio host speaks at home: simple, spoken, affectionate, a little playful. Write names in that script too. Do not mix in words from other languages unless the family used them. No emojis, no stage directions.

Return JSON with:
- greeting: one short sentence that opens the show.
- notes: one entry per note, in exactly the order the notes are given, each with two spoken lines:
  - intro: one sentence said BEFORE the note plays. Say who is speaking and tease the topic. Do not give away what they say.
  - after: said AFTER the note plays. Follow the instruction given with that note.
- signoff: one short sentence that closes the show.

Rules:
- Every line is something you say out loud to the family. Never mention note numbers, languages, instructions or anything technical.
- Keep every line under 200 characters.
- Only say things that are in the notes. Do not invent news.`;
}

const AFTER_SAME = "React in a few warm words. The family just heard and understood this, so do not repeat it.";
const AFTER_OTHER =
  "The family could not understand this one. First say plainly what the person said, in at most 15 words, then add a few warm words.";

function scriptUser(notes: NoteRow[], lang: Lang): string {
  return notes
    .map(
      (n, i) =>
        `Note ${i + 1} of ${notes.length}\nSpeaker: ${n.speaker}\nSummary: ${n.gist_en}\nWhat they said: ${n.transcript}\nInstruction for "after": ${n.language === lang ? AFTER_SAME : AFTER_OTHER}`,
    )
    .join("\n\n");
}

export async function writeScript(
  notes: NoteRow[],
  lang: Lang,
  groupName: string,
  episodeId: string,
  model: "sarvam-105b" | "sarvam-105b-conversations" = SCRIPT_MODEL,
): Promise<ScriptSegment[]> {
  const keys = notes.map((_, i) => `n${i + 1}`);
  let reason = "";
  // At most three paid attempts, about ₹0.03 each. Seen live: roughly one
  // answer in four is unusable, and two in a row has happened.
  for (let attempt = 1; attempt <= SCRIPT_ATTEMPTS; attempt++) {
    let raw: unknown;
    try {
      raw = await chat<unknown>(
        {
          system: scriptSystem(LANGUAGE_NAME_EN[lang], groupName),
          user: scriptUser(notes, lang),
          schema: SCRIPT_SCHEMA,
          maxTokens: 1500,
          temperature: 0.7,
          model,
          mock: () => ({
            greeting: "నమస్కారం! ఈరోజు మన కుటుంబ కబుర్లు విందాం.",
            notes: keys.map((_key, i) => ({
              intro: `ఇప్పుడు ${notes[i]!.speaker} ఏం చెప్పారో విందాం.`,
              after: "భలే బాగుంది.",
            })),
            signoff: "ఈరోజుకి ఇంతే. రేపు మళ్ళీ కలుద్దాం!",
          }),
        },
        { ref: `episode:${episodeId}:script:${lang}:${attempt}` },
      );
    } catch (err) {
      // An answer that is not JSON (no HTTP status) counts as a bad script
      // and uses up an attempt. Anything else, such as the cap, stops here.
      if (!(err instanceof SarvamError) || err.status !== undefined) throw err;
      reason = err.message;
      continue;
    }
    const checked = validateScript(raw, keys);
    if (checked.ok) return checked.segments;
    reason = checked.reason;
  }
  throw new Error(`host script rejected ${SCRIPT_ATTEMPTS} times: ${reason}`);
}

/** Runs fn over items with at most `limit` in flight, keeping the order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * The languages a group's show is made in: its members' listening
 * languages, most common first, capped so cost cannot grow with the group.
 */
export async function groupLanguages(groupId: string): Promise<Lang[]> {
  const { data, error } = await supabaseAdmin()
    .from("memberships")
    .select("profiles(listen_lang)")
    .eq("group_id", groupId);
  if (error) throw new Error(`members read failed: ${error.message}`);
  const counts = new Map<Lang, number>();
  for (const row of data ?? []) {
    const lang = (row.profiles as unknown as { listen_lang: Lang } | null)?.listen_lang;
    if (lang) counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_LANGS_PER_GROUP)
    .map(([lang]) => lang);
}

/**
 * Builds the show for one group and date. Safe to call twice: a ready show
 * is returned as it is unless force is set, and forced rebuilds are capped.
 * Makes one variant per language. Both the schedule (phase 2) and the
 * owner's button call this.
 */
export async function buildEpisode(
  groupId: string,
  showDate: string,
  langs: Lang[],
  opts: { force?: boolean } = {},
): Promise<BuildResult> {
  const db = supabaseAdmin();

  // Claim the build. The unique key on (group, date) means two callers
  // cannot both insert; the loser falls through to the existing row.
  const created = await db
    .from("episodes")
    .insert({ group_id: groupId, show_date: showDate, status: "building", build_count: 1 })
    .select("id")
    .maybeSingle();

  let episodeId: string;
  if (created.data) {
    episodeId = created.data.id as string;
  } else {
    const found = await db
      .from("episodes")
      .select("id, status, build_count, updated_at")
      .eq("group_id", groupId)
      .eq("show_date", showDate)
      .maybeSingle();
    if (found.error || !found.data) {
      throw new Error(`episode read failed: ${found.error?.message ?? created.error?.message}`);
    }
    const row = found.data as { id: string; status: string; build_count: number; updated_at: string };
    episodeId = row.id;
    const fresh = Date.now() - new Date(row.updated_at).getTime() < STALE_BUILD_MS;
    if (row.status === "building" && fresh) return { status: "building" };
    if (row.status === "ready" && !opts.force) return { status: "ready", reused: true, episodeId };
    if (row.build_count >= MAX_BUILDS_PER_SHOW) return { status: "limit" };
    // Only one caller wins this update, because it checks the old count.
    const claimed = await db
      .from("episodes")
      .update({ status: "building", build_count: row.build_count + 1, updated_at: new Date().toISOString() })
      .eq("id", episodeId)
      .eq("build_count", row.build_count)
      .select("id");
    if (claimed.error) throw new Error(`episode claim failed: ${claimed.error.message}`);
    if ((claimed.data ?? []).length === 0) return { status: "building" };
  }

  const finish = (fields: Record<string, unknown>) =>
    db.from("episodes").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", episodeId);

  try {
    const group = await db.from("groups").select("name").eq("id", groupId).single();
    if (group.error) throw new Error(`group read failed: ${group.error.message}`);

    const found = await db
      .from("notes")
      .select("id, transcript, gist_en, language, clip_path, clip_start, clip_end, profiles(display_name)")
      .eq("group_id", groupId)
      .eq("show_date", showDate)
      .eq("status", "transcribed")
      .not("clip_path", "is", null)
      .order("created_at");
    if (found.error) throw new Error(`notes read failed: ${found.error.message}`);

    const notes: NoteRow[] = (found.data ?? []).map((n) => ({
      id: n.id as string,
      transcript: n.transcript as string,
      gist_en: (n.gist_en as string | null) ?? "",
      language: (n.language as Lang | null) ?? null,
      clip_path: n.clip_path as string,
      clip_start: Number(n.clip_start),
      clip_end: Number(n.clip_end),
      speaker: (n.profiles as unknown as { display_name: string } | null)?.display_name ?? "Someone",
    }));

    if (notes.length === 0) {
      await finish({ status: "empty" });
      return { status: "empty" };
    }

    // One variant per listening language. They share the same member clips;
    // only the host's script and speech differ.
    for (const lang of langs) {
      const voice = HOST_VOICE[lang];
      const script = await writeScript(notes, lang, group.data.name as string, episodeId);

      // One speech request per host line, three at a time. The script
      // validator has already bounded how many lines and characters there are.
      const spoken = await mapLimit(script, 3, (segment) =>
        segment.type === "host"
          ? speak(
              { text: segment.text, language: lang, voice },
              { ref: `episode:${episodeId}:tts:${lang}` },
              (text) => tone(Math.min(4, Math.max(1, text.length / 25))),
            )
          : Promise.resolve(null),
      );
      const segments: ManifestSegment[] = script.map((segment, i) => {
        if (segment.type === "host") {
          return { type: "host", audio: spoken[i]!.audioPath, text: segment.text };
        }
        const note = notes[Number(segment.note.slice(1)) - 1]!;
        return {
          type: "clip",
          note_id: note.id,
          audio: note.clip_path,
          speaker: note.speaker,
          start: 0,
          end: Math.round((note.clip_end - note.clip_start) * 100) / 100,
        };
      });

      const manifest: Manifest = { episode_id: episodeId, lang, segments };
      const saved = await db
        .from("episode_variants")
        .upsert({ episode_id: episodeId, language: lang, manifest });
      if (saved.error) throw new Error(`variant write failed: ${saved.error.message}`);
    }

    await finish({ status: "ready", headline_note_id: notes[0]!.id });
    return { status: "ready", reused: false, episodeId };
  } catch (err) {
    await finish({ status: "failed" });
    throw err;
  }
}
