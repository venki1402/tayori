import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Runs against the real Supabase project (no local Docker stack). It creates
// two throwaway users and groups, checks what each can see through the
// public key, and deletes everything afterwards. It makes no Sarvam calls.
process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const run = crypto.randomUUID().slice(0, 8);
const password = crypto.randomUUID();
const SHOW_DATE = "2026-01-01";
const TABLES = [
  "profiles", "groups", "group_secrets", "memberships", "notes",
  "daily_prompts", "episodes", "episode_variants", "listens", "note_translations",
  "tts_cache", "usage_log", "prompt_translations",
] as const;

type Side = { userId: string; groupId: string; episodeId: string; noteId: string; client: SupabaseClient };
const side = {} as { a: Side; b: Side };
let usageId: number;
const createdUsers: string[] = [];
const createdGroups: string[] = [];

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

async function makeSide(label: string): Promise<Side> {
  const email = `rls-${run}-${label}@example.com`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const userId = created.data.user.id;
  createdUsers.push(userId);

  await must(admin.from("profiles").insert({
    id: userId, display_name: `Test ${label}`, speak_lang: "hi-IN", listen_lang: "hi-IN",
  }));
  const group = await must(
    admin.from("groups").insert({ name: `rls-${run}-${label}`, created_by: userId }).select("id").single(),
  );
  const groupId = group.id as string;
  createdGroups.push(groupId);
  await must(admin.from("group_secrets").insert({ group_id: groupId, slack_webhook_url: "https://example.com/hook" }));
  await must(admin.from("memberships").insert({ group_id: groupId, user_id: userId, role: "owner" }));
  const note = await must(
    admin.from("notes").insert({
      group_id: groupId, user_id: userId, show_date: SHOW_DATE, audio_path: `test/${run}-${label}.mp3`,
    }).select("id").single(),
  );
  const noteId = note.id as string;
  await must(admin.from("note_translations").insert({ note_id: noteId, language: "en-IN", text: "hello" }));
  await must(admin.from("daily_prompts").insert({ group_id: groupId, show_date: SHOW_DATE, question: "?" }));
  const episode = await must(
    admin.from("episodes").insert({ group_id: groupId, show_date: SHOW_DATE }).select("id").single(),
  );
  const episodeId = episode.id as string;
  await must(admin.from("episode_variants").insert({ episode_id: episodeId, language: "hi-IN", manifest: {} }));
  await must(admin.from("listens").insert({ episode_id: episodeId, user_id: userId }));

  const client = createClient(url, publishable, { auth: { persistSession: false } });
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw new Error(signedIn.error.message);
  return { userId, groupId, episodeId, noteId, client };
}

beforeAll(async () => {
  side.a = await makeSide("a");
  side.b = await makeSide("b");
  await must(admin.from("tts_cache").insert({
    content_hash: `rls-${run}`, language: "hi-IN", voice: "test", audio_path: "test/x.mp3", characters: 1,
  }));
  const usage = await must(
    admin.from("usage_log").insert({
      api: "stt", model: "test", units: 0, unit: "second", cost_inr: 0, ref: `rls-test:${run}`,
    }).select("id").single(),
  );
  usageId = usage.id as number;
});

afterAll(async () => {
  await admin.from("tts_cache").delete().eq("content_hash", `rls-${run}`);
  if (usageId) await admin.from("usage_log").delete().eq("id", usageId);
  // Tracked as they are made, so a failed setup still cleans up.
  for (const id of createdGroups) await admin.from("groups").delete().eq("id", id); // cascades
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id); // cascades to profile
});

describe("a member reads only their own groups", () => {
  it("sees exactly one row of their own in each group table", async () => {
    const { client, groupId, userId, episodeId } = side.a;
    const groups = await must(client.from("groups").select("id"));
    expect(groups.map((g) => g.id)).toEqual([groupId]);
    const profiles = await must(client.from("profiles").select("id"));
    expect(profiles.map((p) => p.id)).toEqual([userId]);
    for (const table of ["memberships", "notes", "daily_prompts", "episodes"] as const) {
      const rows = await must(client.from(table).select("group_id"));
      expect(rows.map((r) => r.group_id), table).toEqual([groupId]);
    }
    const listens = await must(client.from("listens").select("episode_id"));
    expect(listens.map((r) => r.episode_id)).toEqual([episodeId]);
  });

  it("cannot read what was said, even in their own group", async () => {
    // Give-to-get is applied by the server, so show content never comes
    // straight from the database: not the manifests, not the clip text,
    // and not the columns of a note or a show that hold words.
    const { client } = side.a;
    for (const table of ["episode_variants", "note_translations"] as const) {
      const { data, error } = await client.from(table).select("*");
      expect(error !== null || data?.length === 0, table).toBe(true);
    }
    for (const column of ["transcript", "words", "gist_en", "audio_path", "clip_path"]) {
      const { data, error } = await client.from("notes").select(column);
      expect(error !== null && !data, `notes.${column}`).toBe(true);
    }
    const summary = await client.from("episodes").select("summary");
    expect(summary.error !== null && !summary.data, "episodes.summary").toBe(true);
  });

  it("cannot read the other group even by asking for it directly", async () => {
    const { client } = side.a;
    const other = side.b;
    expect(await must(client.from("groups").select("id").eq("id", other.groupId))).toEqual([]);
    expect(await must(client.from("notes").select("id").eq("group_id", other.groupId))).toEqual([]);
    expect(await must(client.from("memberships").select("user_id").eq("group_id", other.groupId))).toEqual([]);
    expect(await must(client.from("episodes").select("id").eq("group_id", other.groupId))).toEqual([]);
    expect(await must(client.from("profiles").select("id").eq("id", other.userId))).toEqual([]);
  });

  it("sees a group-mate's profile once they share a group", async () => {
    await must(admin.from("memberships").insert({ group_id: side.a.groupId, user_id: side.b.userId }));
    const profiles = await must(side.a.client.from("profiles").select("id").eq("id", side.b.userId));
    expect(profiles).toHaveLength(1);
    // B is now in A's group, but A still cannot see B's own group.
    expect(await must(side.a.client.from("groups").select("id").eq("id", side.b.groupId))).toEqual([]);
    await must(admin.from("memberships").delete().eq("group_id", side.a.groupId).eq("user_id", side.b.userId));
  });

  it("cannot read a group-mate's note that was kept out of the show", async () => {
    const { client, groupId, userId } = side.a;
    await must(admin.from("memberships").insert({ group_id: groupId, user_id: side.b.userId }));
    const insert = (user: string, safe: boolean, path: string) =>
      must(admin.from("notes").insert({
        group_id: groupId, user_id: user, show_date: "2026-01-02", audio_path: path, safe_to_air: safe,
      }));
    await insert(side.b.userId, false, "theirs-withheld");
    await insert(side.b.userId, true, "theirs-fine");
    await insert(userId, false, "mine-withheld");
    const seen = await must(client.from("notes").select("id").eq("show_date", "2026-01-02"));
    const paths = await must(admin.from("notes").select("audio_path").in("id", seen.map((n) => n.id)));
    expect(paths.map((n) => n.audio_path).sort()).toEqual(["mine-withheld", "theirs-fine"]);
    await must(admin.from("notes").delete().eq("group_id", groupId).eq("show_date", "2026-01-02"));
    await must(admin.from("memberships").delete().eq("group_id", groupId).eq("user_id", side.b.userId));
  });

  it("sees shows built since joining, plus the one that was the latest when they joined", async () => {
    const { groupId } = side.a;
    const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
    // B joined A's group an hour ago.
    await must(admin.from("memberships").insert({ group_id: groupId, user_id: side.b.userId, joined_at: ago(1) }));
    const shows = [
      { show_date: "2026-02-01", status: "ready", created_at: ago(72) }, // long before B joined
      { show_date: "2026-02-02", status: "ready", created_at: ago(24) }, // the latest when B joined
      { show_date: "2026-02-03", status: "failed", created_at: ago(2) }, // before B joined, never finished
      { show_date: "2026-02-04", status: "ready", created_at: ago(0.5) }, // after B joined
    ];
    const made = await must(
      admin.from("episodes").insert(shows.map((s) => ({ ...s, group_id: groupId }))).select("id, show_date"),
    );
    const idOf = (day: string) => made.find((e) => e.show_date === day)!.id as string;
    await must(admin.from("episode_variants").insert(made.map((e) => ({ episode_id: e.id, language: "hi-IN", manifest: {} }))));
    await must(admin.from("listens").insert(made.map((e) => ({ episode_id: e.id, user_id: side.a.userId }))));
    try {
      const ids = made.map((e) => e.id as string);
      const visible = ["2026-02-02", "2026-02-04"];
      const episodes = await must(side.b.client.from("episodes").select("show_date").in("id", ids));
      expect(episodes.map((e) => e.show_date).sort()).toEqual(visible);
      const listens = await must(side.b.client.from("listens").select("episode_id").in("episode_id", ids));
      expect(listens.map((r) => r.episode_id).sort()).toEqual(visible.map(idOf).sort());
      // Asking for the old show by its id gives nothing. Manifests are not
      // readable by members at all, for any show.
      expect(await must(side.b.client.from("episodes").select("id").eq("id", idOf("2026-02-01")))).toEqual([]);
      const manifests = await side.b.client.from("episode_variants").select("manifest").in("episode_id", ids);
      expect(manifests.error !== null || manifests.data?.length === 0).toBe(true);
    } finally {
      await admin.from("episodes").delete().in("id", made.map((e) => e.id)); // cascades
      await admin.from("memberships").delete().eq("group_id", groupId).eq("user_id", side.b.userId);
    }
  });

  it("cannot read server-only tables", async () => {
    for (const table of ["group_secrets", "tts_cache", "usage_log", "prompt_translations"] as const) {
      const { data, error } = await side.a.client.from(table).select("*");
      expect(error !== null || data?.length === 0, table).toBe(true);
    }
  });

  it("cannot write anything", async () => {
    const { client, groupId, userId } = side.a;
    const attempts = [
      client.from("notes").insert({ group_id: groupId, user_id: userId, show_date: SHOW_DATE, audio_path: "x" }),
      client.from("memberships").insert({ group_id: side.b.groupId, user_id: userId }),
      client.from("groups").update({ name: "hacked" }).eq("id", groupId).select(),
      client.from("notes").delete().eq("group_id", groupId).select(),
      client.from("usage_log").delete().eq("id", usageId).select(),
    ];
    for (const attempt of attempts) {
      const { data, error } = await attempt;
      expect(error !== null || (data ?? []).length === 0).toBe(true);
    }
    const group = await must(admin.from("groups").select("name").eq("id", groupId).single());
    expect(group.name).toBe(`rls-${run}-a`);
    const notes = await must(admin.from("notes").select("id").eq("group_id", groupId));
    expect(notes).toHaveLength(1);
  });
});

describe("a visitor who is not signed in", () => {
  it("reads nothing from any table", async () => {
    const anon = createClient(url, publishable, { auth: { persistSession: false } });
    for (const table of TABLES) {
      const { data, error } = await anon.from(table).select("*");
      expect(error !== null || data?.length === 0, table).toBe(true);
    }
  });
});
