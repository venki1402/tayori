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
 * The latest ready show as this member may see it. Used by the player, the
 * MP3 download and the clip text, so all three apply give-to-get the same
 * way: a locked member gets no manifest, and therefore no audio or text.
 *
 * The caller has already checked that the member belongs to the group.
 * Members cannot read manifests or summaries from the database themselves,
 * so everything here is read with the server's key, and the content only
 * after the lock has been checked.
 */
export async function latestShowFor(session: Session, groupId: string): Promise<LatestShow> {
  const admin = supabaseAdmin();
  const [episode, profile, group] = await Promise.all([
    admin
      .from("episodes")
      .select("id, show_date, build_count, streak")
      .eq("group_id", groupId)
      .eq("status", "ready")
      // Most recently built, not highest date: the two differ when a
      // group's cut-off time has just been changed.
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin.from("profiles").select("listen_lang").eq("id", session.userId).single(),
    admin.from("groups").select("give_to_get").eq("id", groupId).single(),
  ]);
  if (episode.error) throw new Error(`episode read failed: ${episode.error.message}`);
  if (!episode.data) return { state: "none" };
  const date = episode.data.show_date as string;

  // Any note for this show or a later one, including one that was withheld
  // or later removed.
  const gave = await admin
    .from("notes")
    .select("id", { count: "exact", head: true })
    .eq("group_id", groupId)
    .eq("user_id", session.userId)
    .gte("show_date", date)
    .in("status", ["transcribed", "removed"]);
  // A read that failed counts as locked, never as unlocked.
  const unlocked = isUnlocked({
    giveToGet: group.data?.give_to_get !== false,
    gaveSince: !gave.error && (gave.count ?? 0) > 0,
  });
  if (!unlocked) return { state: "locked", date };

  const content = await admin
    .from("episodes")
    .select("summary, episode_variants(language, manifest, mp3_path)")
    .eq("id", episode.data.id)
    .single();
  if (content.error) throw new Error(`show read failed: ${content.error.message}`);
  const variants = content.data.episode_variants as unknown as {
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
    summary: (content.data.summary as string | null) ?? null,
    language: variant.language,
    inMyLanguage: variant.language === wanted,
    manifest: variant.manifest,
    mp3Path: variant.mp3_path,
  };
}
