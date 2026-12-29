import { randomUUID } from "node:crypto";
import { DEMO_BUILDS_PER_DAY, DEMO_COPIES_PER_DAY, MAX_BUILDS_PER_SHOW } from "@/lib/limits";
import { addDays, scheduledShowDate } from "@/lib/pipeline/dates";
import type { Manifest } from "@/lib/pipeline/episode";
import { isMock } from "@/lib/sarvam";
import { startOfIstDay } from "@/lib/sarvam/usage";
import { supabaseAdmin } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;

/** Everything a template group holds, read once. */
export type Template = {
  group: { id: string; name: string; type: string; cutoff_time: string; time_zone: string };
  members: { user_id: string }[];
  notes: Row[];
  episodes: Row[];
  variants: Row[];
  prompts: { show_date: string; question: string }[];
};

export type CopyPlan = {
  group: Row;
  memberships: Row[];
  notes: Row[];
  episodes: Row[];
  variants: Row[];
  prompts: Row[];
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/**
 * The rows of a visitor's private copy of a template. Nothing is read or
 * written here, so the rules can be tested:
 *
 * - Dates move so the template's newest show becomes the day before the
 *   show that is open right now. The demo never looks old.
 * - Notes that were waiting in the template wait in the copy's open show.
 * - Copied notes and shows keep their audio paths and point back at their
 *   originals. Ids inside each manifest are rewritten to the copy's.
 * - The visitor owns the copy, with the seeded members beside them.
 * - Copied shows cannot be remade (their build count starts at the limit).
 */
export function planCopy(
  template: Template,
  input: { visitorId: string; now: Date; newId?: () => string },
): CopyPlan {
  const newId = input.newId ?? randomUUID;
  const { now } = input;
  const groupId = newId();
  const ready = template.episodes
    .filter((e) => e.status === "ready")
    .sort((a, b) => String(a.show_date).localeCompare(String(b.show_date)));
  const newest = ready.at(-1);
  const openDate = scheduledShowDate(template.group, now);
  const shift = newest ? daysBetween(String(newest.show_date), openDate) - 1 : 0;
  const moved = (date: unknown) => addDays(String(date), shift);

  // Everyone has been in the group a month: old enough to see every show
  // and to be mentioned when they send nothing.
  const joinedAt = new Date(now.getTime() - 30 * DAY).toISOString();
  const memberships: Row[] = [
    // The visitor is never named as missed in a show they closed themselves.
    { group_id: groupId, user_id: input.visitorId, role: "owner", joined_at: joinedAt, missed_mention_paused: true },
    ...template.members
      .filter((m) => m.user_id !== input.visitorId)
      // Every row carries every column: rows inserted together share one column list.
      .map((m) => ({ group_id: groupId, user_id: m.user_id, role: "member", joined_at: joinedAt, missed_mention_paused: false })),
  ];

  // The newest show was "built" an hour ago, the one before it a day
  // earlier, and so on. The order is what "Earlier shows" sorts by.
  const builtAt = new Map<string, string>();
  ready.forEach((e, i) => {
    const age = HOUR + (ready.length - 1 - i) * DAY;
    builtAt.set(String(e.id), new Date(now.getTime() - age).toISOString());
  });
  const builtForDate = new Map(ready.map((e) => [String(e.show_date), builtAt.get(String(e.id))!]));

  const noteIds = new Map(template.notes.map((n) => [String(n.id), newId()]));
  const usable = template.notes.filter((n) => n.status === "transcribed");
  const notes: Row[] = usable.map((n, i) => {
    const built = builtForDate.get(String(n.show_date));
    // Sent a couple of hours before its show; waiting notes, just now.
    const sent = built ? Date.parse(built) - 2 * HOUR : now.getTime() - HOUR / 2;
    return {
      ...n,
      id: noteIds.get(String(n.id))!,
      group_id: groupId,
      show_date: moved(n.show_date),
      reply_to_note_id: n.reply_to_note_id ? (noteIds.get(String(n.reply_to_note_id)) ?? null) : null,
      copied_from: n.id,
      created_at: new Date(sent + i * 60 * 1000).toISOString(),
    };
  });

  const episodeIds = new Map(ready.map((e) => [String(e.id), newId()]));
  const episodes: Row[] = ready.map((e) => ({
    ...e,
    id: episodeIds.get(String(e.id))!,
    group_id: groupId,
    show_date: moved(e.show_date),
    headline_note_id: e.headline_note_id ? (noteIds.get(String(e.headline_note_id)) ?? null) : null,
    build_count: MAX_BUILDS_PER_SHOW,
    // Never posted anywhere: these are someone else's seeded words.
    summary_posted_at: null,
    // The written summary names its day in its first line.
    summary: typeof e.summary === "string" ? e.summary.replaceAll(String(e.show_date), moved(e.show_date)) : e.summary,
    copied_from: e.id,
    created_at: builtAt.get(String(e.id))!,
    updated_at: builtAt.get(String(e.id))!,
  }));

  const variants: Row[] = template.variants
    .filter((v) => episodeIds.has(String(v.episode_id)))
    .map((v) => {
      const episodeId = episodeIds.get(String(v.episode_id))!;
      const manifest = v.manifest as Manifest;
      return {
        episode_id: episodeId,
        language: v.language,
        duration_sec: v.duration_sec ?? null,
        // The single-file MP3 is made again on request; it is not shared.
        mp3_path: null,
        manifest: {
          ...manifest,
          episode_id: episodeId,
          segments: manifest.segments.map((s) =>
            s.type === "clip" ? { ...s, note_id: noteIds.get(s.note_id) ?? s.note_id } : s,
          ),
        },
      };
    });

  return {
    group: {
      id: groupId,
      name: template.group.name,
      type: template.group.type,
      cutoff_time: template.group.cutoff_time,
      time_zone: template.group.time_zone,
      // A visitor must be able to listen without recording first.
      give_to_get: false,
      created_by: input.visitorId,
      demo_source: template.group.id,
    },
    memberships,
    notes,
    episodes,
    variants,
    prompts: template.prompts.map((p) => ({
      group_id: groupId,
      show_date: moved(p.show_date),
      question: p.question,
    })),
  };
}

/** Set by the seed script once a template has every show it should. */
const READY = { demo_ready: true };

/** The key a template is stored under. Mock runs never see live templates. */
export const templateKey = (kind: string) => (isMock() ? `mock-${kind}` : kind);

/** Which demos exist right now, as kinds: family, friends, team. */
export async function availableDemos(): Promise<string[]> {
  const prefix = isMock() ? "mock-" : "";
  const { data, error } = await supabaseAdmin()
    .from("groups")
    .select("demo_key")
    .not("demo_key", "is", null)
    .contains("settings", READY);
  if (error) throw new Error(`demo list failed: ${error.message}`);
  return (data ?? [])
    .map((g) => g.demo_key as string)
    .filter((key) => key.startsWith("mock-") === (prefix !== ""))
    .map((key) => key.slice(prefix.length));
}

async function readTemplate(templateId: string): Promise<Template> {
  const db = supabaseAdmin();
  const [group, members, notes, episodes, prompts] = await Promise.all([
    db.from("groups").select("id, name, type, cutoff_time, time_zone").eq("id", templateId).single(),
    db.from("memberships").select("user_id").eq("group_id", templateId).order("joined_at"),
    db.from("notes").select("*").eq("group_id", templateId).eq("status", "transcribed").order("created_at"),
    db.from("episodes").select("*").eq("group_id", templateId).eq("status", "ready"),
    db.from("daily_prompts").select("show_date, question").eq("group_id", templateId),
  ]);
  const failed = [group, members, notes, episodes, prompts].find((r) => r.error);
  if (failed?.error) throw new Error(`template read failed: ${failed.error.message}`);
  const ids = (episodes.data ?? []).map((e) => e.id as string);
  const variants = ids.length
    ? await db.from("episode_variants").select("*").in("episode_id", ids)
    : { data: [], error: null };
  if (variants.error) throw new Error(`template read failed: ${variants.error.message}`);
  return {
    group: group.data as Template["group"],
    members: (members.data ?? []) as Template["members"],
    notes: (notes.data ?? []) as Row[],
    episodes: (episodes.data ?? []) as Row[],
    variants: (variants.data ?? []) as Row[],
    prompts: (prompts.data ?? []) as Template["prompts"],
  };
}

export type CopyResult = { id: string } | { refused: "no_demo" | "demo_busy" };

/**
 * The visitor's copy of a demo, made if they do not have one. Asking twice
 * returns the same copy. Makes no Sarvam call.
 */
export async function copyDemo(kind: string, visitorId: string, now = new Date()): Promise<CopyResult> {
  const db = supabaseAdmin();
  const template = await db
    .from("groups")
    .select("id")
    .eq("demo_key", templateKey(kind))
    .contains("settings", READY)
    .maybeSingle();
  if (!template.data) return { refused: "no_demo" };
  const templateId = template.data.id as string;

  const mine = () =>
    db.from("groups").select("id").eq("demo_source", templateId).eq("created_by", visitorId).maybeSingle();
  const existing = await mine();
  if (existing.data) return { id: existing.data.id as string };

  const today = await db
    .from("groups")
    .select("id", { count: "exact", head: true })
    .not("demo_source", "is", null)
    .gte("created_at", startOfIstDay(now).toISOString());
  if ((today.count ?? 0) >= DEMO_COPIES_PER_DAY) return { refused: "demo_busy" };

  const plan = planCopy(await readTemplate(templateId), { visitorId, now });
  const group = await db.from("groups").insert(plan.group);
  if (group.error) {
    // The unique index refused a second copy: another tap got there first.
    const other = await mine();
    if (other.data) return { id: other.data.id as string };
    throw new Error(`demo copy failed: ${group.error.message}`);
  }
  const groupId = plan.group.id as string;
  try {
    // In order: each table refers to the one before it. A note that answers
    // another is written after the note it answers.
    const steps: [string, Row[]][] = [
      ["memberships", plan.memberships],
      ["notes", plan.notes.filter((n) => !n.reply_to_note_id)],
      ["notes", plan.notes.filter((n) => n.reply_to_note_id)],
      ["episodes", plan.episodes],
      ["episode_variants", plan.variants],
      ["daily_prompts", plan.prompts],
    ];
    for (const [table, rows] of steps) {
      if (rows.length === 0) continue;
      const { error } = await db.from(table).insert(rows);
      if (error) throw new Error(`demo copy failed at ${table}: ${error.message}`);
    }
  } catch (err) {
    // Half a copy is worse than none. The rows go with the group.
    await db.from("groups").delete().eq("id", groupId);
    throw err;
  }
  return { id: groupId };
}

/**
 * How many shows visitors have made in demo copies, remakes included:
 * in one copy, and across the site since midnight in India.
 */
export async function demoBuildsUsed(groupId: string, now = new Date()): Promise<{ copy: number; today: number }> {
  const db = supabaseAdmin();
  const [copy, today] = await Promise.all([
    db.from("episodes").select("build_count").eq("group_id", groupId).is("copied_from", null),
    db
      .from("episodes")
      .select("build_count, groups!inner(demo_source)")
      .is("copied_from", null)
      .not("groups.demo_source", "is", null)
      .gte("created_at", startOfIstDay(now).toISOString()),
  ]);
  if (copy.error || today.error) throw new Error("demo limits read failed");
  const sum = (rows: { build_count: unknown }[] | null) =>
    (rows ?? []).reduce((n, r) => n + Number(r.build_count), 0);
  return { copy: sum(copy.data), today: sum(today.data) };
}

export const demoDayIsFull = (used: { today: number }) => used.today >= DEMO_BUILDS_PER_DAY;
