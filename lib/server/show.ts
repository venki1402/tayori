import { isUnlocked } from "@/lib/pipeline/engagement";
import type { Manifest } from "@/lib/pipeline/episode";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Session } from "./auth";

export type LatestShow =
  | { state: "none" }
  | { state: "locked"; date: string }
  | {
      state: "open";
      episodeId: string;
      date: string;
      buildCount: number;
      streak: number;
      summary: string | null;
      language: string;
      inMyLanguage: boolean;
      manifest: Manifest;
      mp3Path: string | null;
    };

/**
 * The latest ready show as this member may see it. Used by the player and
 * by the MP3 download, so both apply give-to-get the same way: a locked
 * member gets no manifest, and therefore no audio.
 */
export async function latestShowFor(session: Session, groupId: string): Promise<LatestShow> {
  // Read as the member: row-level security guards episodes and variants.
  const [episode, profile] = await Promise.all([
    session.db
      .from("episodes")
      .select("id, show_date, build_count, created_at, streak, summary, episode_variants(language, manifest, mp3_path)")
      .eq("group_id", groupId)
      .eq("status", "ready")
      // Most recently built, not highest date: the two differ when a
      // group's cut-off time has just been changed.
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    session.db.from("profiles").select("listen_lang").eq("id", session.userId).single(),
  ]);
  if (!episode.data) return { state: "none" };
  const date = episode.data.show_date as string;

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
      .gte("show_date", date)
      .in("status", ["transcribed", "removed"]),
  ]);
  const unlocked = isUnlocked({
    giveToGet: group.data?.give_to_get !== false,
    joinedAt: (joined.data?.joined_at as string) ?? new Date().toISOString(),
    builtAt: episode.data.created_at as string,
    gaveSince: (gave.count ?? 0) > 0,
  });
  if (!unlocked) return { state: "locked", date };

  const variants = episode.data.episode_variants as unknown as {
    language: string;
    manifest: Manifest;
    mp3_path: string | null;
  }[];
  const wanted = profile.data?.listen_lang as string | undefined;
  const variant = variants.find((v) => v.language === wanted) ?? variants[0];
  if (!variant) return { state: "none" };
  return {
    state: "open",
    episodeId: episode.data.id as string,
    date,
    buildCount: Number(episode.data.build_count),
    streak: Number(episode.data.streak),
    summary: (episode.data.summary as string | null) ?? null,
    language: variant.language,
    inMyLanguage: variant.language === wanted,
    manifest: variant.manifest,
    mp3Path: variant.mp3_path,
  };
}
