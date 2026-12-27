import { concatMp3 } from "@/lib/audio/ffmpeg";
import { canPlay, EARLIER_SHOWS, pickShow } from "@/lib/pipeline/engagement";
import type { Manifest } from "@/lib/pipeline/episode";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Session } from "./auth";

export type ShowState =
  /** The group has no show this member can see. */
  | { state: "none" }
  /** A date was asked for and this member has no show on it. */
  | { state: "missing" }
  | { state: "locked"; date: string }
  | {
      state: "open";
      episodeId: string;
      date: string;
      /** False for a show reached through "Earlier shows". */
      latest: boolean;
      buildCount: number;
      streak: number;
      summary: string | null;
      language: string;
      inMyLanguage: boolean;
      manifest: Manifest;
      mp3Path: string | null;
    };

type ShowRow = {
  id: string;
  date: string;
  builtAt: string;
  buildCount: number;
  streak: number;
  summary: string | null;
};

/**
 * The shows this member can go to, newest first: the latest and up to
 * EARLIER_SHOWS before it. Read as the member, so row-level security has
 * already left out other groups and shows from before they joined.
 *
 * Newest means first built most recently (created_at). A remake does not
 * reorder the list, and the order survives a change of cut-off time.
 */
export async function visibleShows(session: Session, groupId: string): Promise<ShowRow[]> {
  const { data, error } = await session.db
    .from("episodes")
    .select("id, show_date, build_count, created_at, streak, summary")
    .eq("group_id", groupId)
    .eq("status", "ready")
    .order("created_at", { ascending: false })
    .limit(EARLIER_SHOWS + 1);
  if (error) throw new Error(`episodes read failed: ${error.message}`);
  return (data ?? []).map((e) => ({
    id: e.id as string,
    date: e.show_date as string,
    builtAt: e.created_at as string,
    buildCount: Number(e.build_count),
    streak: Number(e.streak),
    summary: (e.summary as string | null) ?? null,
  }));
}

/**
 * One show as this member may have it: the latest, or the one on `date`.
 * Used by the player and by the MP3 download, so both apply the same rule:
 * a member who may not play a show gets no manifest, and therefore no audio.
 */
export async function showFor(session: Session, groupId: string, date?: string): Promise<ShowState> {
  const shows = await visibleShows(session, groupId);
  if (shows.length === 0 && date === undefined) return { state: "none" };
  const picked = pickShow(shows, date);
  if (!picked) return { state: "missing" };
  const { show, latest } = picked;

  // Give-to-get guards only the latest show, so earlier ones skip the lookups.
  if (latest) {
    const admin = supabaseAdmin();
    const [group, joined, gave] = await Promise.all([
      admin.from("groups").select("give_to_get").eq("id", groupId).single(),
      admin.from("memberships").select("joined_at").eq("group_id", groupId).eq("user_id", session.userId).single(),
      // Any note for this show or a later one, including one that was
      // withheld or later removed.
      admin
        .from("notes")
        .select("id", { count: "exact", head: true })
        .eq("group_id", groupId)
        .eq("user_id", session.userId)
        .gte("show_date", show.date)
        .in("status", ["transcribed", "removed"]),
    ]);
    const unlocked = canPlay({
      latest,
      giveToGet: group.data?.give_to_get !== false,
      joinedAt: (joined.data?.joined_at as string) ?? new Date().toISOString(),
      builtAt: show.builtAt,
      gaveSince: (gave.count ?? 0) > 0,
    });
    if (!unlocked) return { state: "locked", date: show.date };
  }

  const [variantRows, profile] = await Promise.all([
    session.db.from("episode_variants").select("language, manifest, mp3_path").eq("episode_id", show.id),
    session.db.from("profiles").select("listen_lang").eq("id", session.userId).single(),
  ]);
  if (variantRows.error) throw new Error(`variants read failed: ${variantRows.error.message}`);
  const variants = (variantRows.data ?? []) as unknown as {
    language: string;
    manifest: Manifest;
    mp3_path: string | null;
  }[];
  const wanted = profile.data?.listen_lang as string | undefined;
  const variant = variants.find((v) => v.language === wanted) ?? variants[0];
  if (!variant) return date === undefined ? { state: "none" } : { state: "missing" };
  return {
    state: "open",
    episodeId: show.id,
    date: show.date,
    latest,
    buildCount: show.buildCount,
    streak: show.streak,
    summary: show.summary,
    language: variant.language,
    inMyLanguage: variant.language === wanted,
    manifest: variant.manifest,
    mp3Path: variant.mp3_path,
  };
}

/**
 * The storage path of one variant as a single MP3 file. Joined with ffmpeg
 * the first time it is wanted, then reused. Costs no Sarvam credits. The
 * caller decides who may have it: the download route applies give-to-get,
 * the Slack post is the owner's choice for the whole channel.
 */
export async function showMp3Path(show: {
  episodeId: string;
  language: string;
  buildCount: number;
  manifest: Manifest;
  mp3Path: string | null;
}): Promise<string> {
  if (show.mp3Path) return show.mp3Path;
  const admin = supabaseAdmin();
  const storage = admin.storage.from("audio");
  const parts = await Promise.all(
    show.manifest.segments.map(async (segment) => {
      const file = await storage.download(segment.audio);
      if (file.error) throw new Error(`segment download failed: ${file.error.message}`);
      return new Uint8Array(await file.data.arrayBuffer());
    }),
  );
  const mp3 = await concatMp3(parts);
  // The build count is in the name, so a remade show gets a new file.
  const path = `renders/${show.episodeId}-${show.language}-${show.buildCount}.mp3`;
  const upload = await storage.upload(path, mp3, { contentType: "audio/mpeg", upsert: true });
  if (upload.error) throw new Error(`render upload failed: ${upload.error.message}`);
  await admin
    .from("episode_variants")
    .update({ mp3_path: path })
    .eq("episode_id", show.episodeId)
    .eq("language", show.language);
  return path;
}
