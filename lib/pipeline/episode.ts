import { failureCode } from "@/lib/api-errors";
import { tone } from "@/lib/audio/ffmpeg";
import { MAX_BUILDS_PER_SHOW, MAX_LANGS_PER_GROUP, STALE_BUILD_MS } from "@/lib/limits";
import { LANGUAGE_NAME_EN } from "@/lib/voices";
import { isLang, type Lang } from "@/lib/languages";
import { CapReachedError, SarvamError, chat, speak } from "@/lib/sarvam";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isMilestone, missedMembers, nextStreak } from "./engagement";
import { addDays } from "./dates";
import { PERSONAS, hostVoice, isGroupType, type GroupType } from "./persona";
import { SCRIPT_SCHEMA, validateScript, type ScriptSegment } from "./script";
import { selectNotes } from "./select";
import { writeSummary } from "./summary";
import { showMp3Path } from "@/lib/server/show";
import { postMessage, postToSlack, uploadToChannel } from "@/lib/slack";

export type ManifestSegment =
  | { type: "host"; audio: string; text: string }
  | {
      type: "clip";
      note_id: string;
      audio: string;
      speaker: string;
      start: number;
      end: number;
      /** The best note of the day. It airs first. */
      headline?: boolean;
    };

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
  /** What kind of note Prism judged it to be. */
  category: string | null;
  /** Set when this note answers a clip from an earlier show. */
  replyTo?: { speaker: string; gist: string } | null;
};

// Chosen by ear over sarvam-105b: its spoken style is more natural (D20).
const SCRIPT_MODEL = "sarvam-105b-conversations" as const;
const SCRIPT_ATTEMPTS = 3;

function scriptSystem(language: string, groupName: string, type: GroupType): string {
  const persona = PERSONAS[type];
  return `You are the host of a short daily radio show for ${persona.audience}, "${groupName}".
${persona.manner}

The group sent short voice notes. For each note you speak an introduction, then the note itself is played, then you speak a short line after it. The notes are given best first: the first one is today's headline.

The notes can be in any Indian language or English. Whatever language a note is in, you speak ${language}.
Write everything in ${language}, in its own script, the way people actually talk. Write names in that script too. Do not mix in words from other languages unless the group used them. No emojis, no stage directions.

Return JSON with:
- greeting: one short sentence that opens the show and makes people want to hear the headline, without giving it away.
- notes: one entry per note, in exactly the order the notes are given, each with two spoken lines:
  - intro: one sentence said BEFORE the note plays. Say who is speaking and tease the topic. Do not give away what they say.
  - after: said AFTER the note plays. Follow the instruction given with that note.
- signoff: one short sentence that closes the show.

Rules:
- Every line is something you say out loud to the group. Never mention note numbers, languages, instructions or anything technical.
- Keep every line under 200 characters.
- Only say things that are in the notes. Do not invent news.`;
}

const AFTER_SAME = "React in a few words. The group just heard and understood this, so do not repeat it.";
const AFTER_OTHER =
  "The group could not understand this one. First say plainly what the person said, in at most 15 words, then add a few words of your own.";

export type ShowContext = {
  name: string;
  type: GroupType;
  question: string | null;
  /** Members who sent nothing, to be mentioned lightly. At most two. */
  missed: string[];
  /** Set only when the streak has just reached a milestone. */
  streakMilestone: number | null;
};

function scriptUser(notes: NoteRow[], lang: Lang, show: ShowContext): string {
  const asked = show.question
    ? `The group was asked today: "${show.question}" If a note answers it, you may say so in passing.\n\n`
    : "";
  const closing = [
    show.streakMilestone
      ? `The group has now made a show ${show.streakMilestone} days in a row. Celebrate that in the sign-off.`
      : "",
    show.missed.length > 0
      ? `These people did not send a note today: ${show.missed.join(" and ")}. In the sign-off, say in a few light, kind words that they were missed. No scolding.`
      : "",
  ].filter(Boolean);
  const body = notes
    .map((n, i) => {
      const reply = n.replyTo
        ? `\nThis is a reply to what ${n.replyTo.speaker} said in an earlier show (${n.replyTo.gist}). Say in the intro that it is an answer to that.`
        : "";
      return `Note ${i + 1} of ${notes.length}${i === 0 ? " (the headline)" : ""}\nSpeaker: ${n.speaker}\nKind: ${n.category ?? "daily"}\nSummary: ${n.gist_en}\nWhat they said: ${n.transcript}${reply}\nInstruction for "after": ${n.language === lang ? AFTER_SAME : AFTER_OTHER}`;
    })
    .join("\n\n");
  return asked + body + (closing.length ? `\n\nFor the sign-off:\n${closing.join("\n")}` : "");
}

export async function writeScript(
  notes: NoteRow[],
  lang: Lang,
  group: ShowContext,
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
          system: scriptSystem(LANGUAGE_NAME_EN[lang], group.name, group.type),
          user: scriptUser(notes, lang, group),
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
      // (The cap error has no status either, so it is named.)
      if (!(err instanceof SarvamError) || err instanceof CapReachedError || err.status !== undefined) throw err;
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

/** Which languages to build: the Slack channel's first, then the most common. */
export function pickLanguages(listening: Lang[], slackLang: Lang | null): Lang[] {
  const counts = new Map<Lang, number>();
  for (const lang of listening) counts.set(lang, (counts.get(lang) ?? 0) + 1);
  const common = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([lang]) => lang);
  const ordered = slackLang ? [slackLang, ...common.filter((l) => l !== slackLang)] : common;
  return ordered.slice(0, MAX_LANGS_PER_GROUP);
}

/**
 * The languages a group's show is made in: its members' listening
 * languages, most common first, capped so cost cannot grow with the group.
 * A team group tied to a Slack channel always gets the channel's language,
 * inside the same cap, because the channel hears that one.
 */
export async function groupLanguages(groupId: string): Promise<Lang[]> {
  const db = supabaseAdmin();
  const [members, group, secret] = await Promise.all([
    db.from("memberships").select("profiles(listen_lang)").eq("group_id", groupId),
    db.from("groups").select("type, slack_lang").eq("id", groupId).single(),
    db.from("group_secrets").select("slack_channel_id").eq("group_id", groupId).maybeSingle(),
  ]);
  if (members.error) throw new Error(`members read failed: ${members.error.message}`);
  if (group.error) throw new Error(`group read failed: ${group.error.message}`);
  const listening = (members.data ?? [])
    .map((row) => (row.profiles as unknown as { listen_lang: Lang } | null)?.listen_lang)
    .filter((lang): lang is Lang => !!lang);
  const slackLang =
    group.data.type === "team" && secret.data?.slack_channel_id && isLang(group.data.slack_lang)
      ? group.data.slack_lang
      : null;
  return pickLanguages(listening, slackLang);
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
  // True when this is a remake of a show people can already play.
  let wasReady = false;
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
    wasReady = row.status === "ready";
  }

  const finish = (fields: Record<string, unknown>) =>
    db.from("episodes").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", episodeId);

  try {
    const [group, prompt] = await Promise.all([
      db.from("groups").select("name, type").eq("id", groupId).single(),
      db.from("daily_prompts").select("question").eq("group_id", groupId).eq("show_date", showDate).maybeSingle(),
    ]);
    if (group.error) throw new Error(`group read failed: ${group.error.message}`);
    const type: GroupType = isGroupType(group.data.type) ? group.data.type : "family";
    // Engagement numbers. Anyone who sent a note counts as having given,
    // including a note Prism kept out: the lock and the streak are not a
    // second penalty.
    const [gave, members, yesterday] = await Promise.all([
      db.from("notes").select("user_id").eq("group_id", groupId).eq("show_date", showDate).eq("status", "transcribed"),
      db.from("memberships").select("user_id, missed_mention_paused, joined_at, profiles(display_name)").eq("group_id", groupId),
      db.from("episodes").select("streak").eq("group_id", groupId).eq("show_date", addDays(showDate, -1)).in("status", ["ready", "empty"]).maybeSingle(),
    ]);
    if (gave.error || members.error) throw new Error("engagement read failed");
    const contributorIds = [...new Set((gave.data ?? []).map((n) => n.user_id as string))];
    const memberCount = (members.data ?? []).length;
    const streak = nextStreak({
      contributors: contributorIds.length,
      members: memberCount,
      previous: yesterday.data ? Number(yesterday.data.streak) : null,
    });
    const counts = { streak, contributor_count: contributorIds.length, member_count: memberCount };

    const show: ShowContext = {
      name: group.data.name as string,
      type,
      question: (prompt.data?.question as string | undefined) ?? null,
      missed: missedMembers(
        (members.data ?? []).map((m) => ({
          id: m.user_id as string,
          name: (m.profiles as unknown as { display_name: string } | null)?.display_name ?? "",
          paused: m.missed_mention_paused as boolean,
          joinedAt: m.joined_at as string,
        })),
        contributorIds,
      ),
      streakMilestone: isMilestone(streak) ? streak : null,
    };

    const found = await db
      .from("notes")
      .select("id, user_id, created_at, score, category, transcript, gist_en, language, clip_path, clip_start, clip_end, reply_to_note_id, profiles(display_name)")
      .eq("group_id", groupId)
      .eq("show_date", showDate)
      .eq("status", "transcribed")
      .not("clip_path", "is", null)
      // Notes Prism kept out never reach the script or the manifest.
      .or("safe_to_air.is.null,safe_to_air.eq.true");
    if (found.error) throw new Error(`notes read failed: ${found.error.message}`);

    // Best first, capped, with at least one note from everyone who posted.
    const ranked = selectNotes(
      (found.data ?? []).map((n) => ({
        id: n.id as string,
        userId: n.user_id as string,
        score: n.score === null ? null : Number(n.score),
        createdAt: n.created_at as string,
        row: n,
      })),
    );
    // What each call-in is answering, so the host can say so.
    const replyIds = ranked.map(({ row }) => row.reply_to_note_id as string | null).filter(Boolean) as string[];
    const originals = replyIds.length
      ? await db.from("notes").select("id, gist_en, profiles(display_name)").in("id", replyIds)
      : { data: [] };
    const originalById = new Map(
      (originals.data ?? []).map((o) => [
        o.id as string,
        {
          speaker: (o.profiles as unknown as { display_name: string } | null)?.display_name ?? "someone",
          gist: (o.gist_en as string | null) ?? "",
        },
      ]),
    );

    const notes: NoteRow[] = ranked.map(({ row: n }) => ({
      id: n.id as string,
      transcript: n.transcript as string,
      gist_en: (n.gist_en as string | null) ?? "",
      language: (n.language as Lang | null) ?? null,
      clip_path: n.clip_path as string,
      clip_start: Number(n.clip_start),
      clip_end: Number(n.clip_end),
      speaker: (n.profiles as unknown as { display_name: string } | null)?.display_name ?? "Someone",
      category: (n.category as string | null) ?? null,
      replyTo: originalById.get(n.reply_to_note_id as string) ?? null,
    }));

    if (notes.length === 0) {
      await finish({ status: "empty", ...counts });
      return { status: "empty" };
    }

    // One variant per listening language. They share the same member clips;
    // only the host's script and speech differ.
    for (const lang of langs) {
      const voice = hostVoice(type, lang);
      const script = await writeScript(notes, lang, show, episodeId);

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
        const index = Number(segment.note.slice(1)) - 1;
        const note = notes[index]!;
        return {
          ...(index === 0 && notes.length > 1 ? { headline: true } : {}),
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
        // A remade show needs a fresh single-file render too.
        .upsert({ episode_id: episodeId, language: lang, manifest, mp3_path: null });
      if (saved.error) throw new Error(`variant write failed: ${saved.error.message}`);
    }

    await finish({ status: "ready", fail_reason: null, headline_note_id: notes[0]!.id, ...counts });

    // Team groups also get the show in writing, posted to Slack once.
    if (type === "team") {
      try {
        await teamSummary(episodeId, groupId, { name: show.name, showDate }, notes);
      } catch (err) {
        // The show itself is ready; a missing summary must not undo that.
        console.error(`team summary failed: ${err instanceof Error ? err.message : "unknown"}`);
      }
    }
    return { status: "ready", reused: false, episodeId };
  } catch (err) {
    // A remake that fails must not take away the show that was working:
    // its variants are still stored, so it goes back to ready.
    await finish({ status: wasReady ? "ready" : "failed", fail_reason: failureCode(err) });
    throw err;
  }
}

/**
 * Writes the summary if the episode has none, and sends it to Slack if the
 * group is connected and this episode has not been sent. Both steps are
 * guarded by what is stored, so a remade show never posts twice.
 * A group tied to a channel gets one message from the bot: the show as an
 * MP3 with the summary as its comment. Otherwise the webhook gets the text.
 */
async function teamSummary(
  episodeId: string,
  groupId: string,
  group: { name: string; showDate: string },
  notes: NoteRow[],
): Promise<void> {
  const db = supabaseAdmin();
  const episode = await db.from("episodes").select("summary, summary_posted_at").eq("id", episodeId).single();
  let summary = episode.data?.summary as string | null;
  if (!summary) {
    summary = await writeSummary(group, notes, `episode:${episodeId}:summary`);
    await db.from("episodes").update({ summary }).eq("id", episodeId);
  }
  if (episode.data?.summary_posted_at) return;
  const secret = await db
    .from("group_secrets")
    .select("slack_webhook_url, slack_channel_id")
    .eq("group_id", groupId)
    .maybeSingle();
  const webhook = secret.data?.slack_webhook_url as string | null | undefined;
  const channel = secret.data?.slack_channel_id as string | null | undefined;
  if (!webhook && !channel) return;
  // Claim the post first, so two builds finishing together cannot both send.
  const claimed = await db
    .from("episodes")
    .update({ summary_posted_at: new Date().toISOString() })
    .eq("id", episodeId)
    .is("summary_posted_at", null)
    .select("id");
  if ((claimed.data ?? []).length === 0) return;
  // The channel wins when both are set, so the summary arrives once.
  const sent = channel
    ? await postShowToChannel(episodeId, groupId, channel, group, summary)
    : await postToSlack(webhook!, summary);
  if (!sent) {
    // Slack refused or was unreachable: release the claim so a remake retries.
    await db.from("episodes").update({ summary_posted_at: null }).eq("id", episodeId);
  }
}

/**
 * The show as one MP3 in the channel, with the summary as its comment. If
 * the file cannot be made or uploaded, the summary still goes out as text.
 * Returns whether anything reached the channel.
 */
async function postShowToChannel(
  episodeId: string,
  groupId: string,
  channelId: string,
  group: { name: string; showDate: string },
  summary: string,
): Promise<boolean> {
  const db = supabaseAdmin();
  try {
    const [settings, episode, variants] = await Promise.all([
      db.from("groups").select("slack_lang").eq("id", groupId).single(),
      db.from("episodes").select("build_count").eq("id", episodeId).single(),
      db.from("episode_variants").select("language, manifest, mp3_path").eq("episode_id", episodeId),
    ]);
    if (variants.error || episode.error) throw new Error("show read failed");
    const rows = variants.data as { language: string; manifest: Manifest; mp3_path: string | null }[];
    // The channel's language if it was built, otherwise whatever was.
    const variant = rows.find((v) => v.language === settings.data?.slack_lang) ?? rows[0];
    if (!variant) throw new Error("no variant to post");
    const path = await showMp3Path({
      episodeId,
      language: variant.language,
      buildCount: Number(episode.data.build_count),
      manifest: variant.manifest,
      mp3Path: variant.mp3_path,
    });
    const file = await db.storage.from("audio").download(path);
    if (file.error) throw new Error(`render download failed: ${file.error.message}`);
    const uploaded = await uploadToChannel({
      channelId,
      filename: `tayori-${group.showDate}.mp3`,
      title: `${group.name}: show for ${group.showDate}`,
      bytes: new Uint8Array(await file.data.arrayBuffer()),
      comment: summary,
    });
    if (uploaded.ok) return true;
    if (uploaded.maybeSent) {
      // Slack never answered the last call, so the file may be in the
      // channel. Counted as posted: a missing post is better than two.
      console.error(`slack audio unconfirmed: ${uploaded.error}`);
      return true;
    }
    throw new Error(`upload refused: ${uploaded.error}`);
  } catch (err) {
    // Slack's error code or a storage message; never a transcript or a link.
    console.error(`slack audio failed: ${err instanceof Error ? err.message : "unknown"}`);
  }
  const text = await postMessage(channelId, summary);
  if (!text.ok) console.error(`slack text failed: ${text.error}`);
  return text.ok;
}
