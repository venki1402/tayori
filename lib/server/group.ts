import { addDays, openShowDate, type Schedule } from "@/lib/pipeline/dates";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Show dates near now that already have an episode, built or building. */
export async function closedShowDates(groupId: string, from: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin()
    .from("episodes")
    .select("show_date, status")
    .eq("group_id", groupId)
    .gte("show_date", addDays(from, -1))
    .in("status", ["building", "ready", "empty"]);
  if (error) throw new Error(`episodes read failed: ${error.message}`);
  return (data ?? []).map((e) => e.show_date as string);
}

/**
 * The show that a note sent now will air in.
 *
 * A demo copy is not built by the schedule, so its notes wait for the
 * visitor to close the show. If they are still waiting when the cut-off
 * passes, the open show stays the one they are in, not the next day's.
 */
export async function currentOpenShow(
  group: Schedule & { id: string; demo_source?: string | null },
): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  const scheduled = openShowDate(group, await closedShowDates(group.id, today));
  if (!group.demo_source) return scheduled;

  const db = supabaseAdmin();
  const last = await db
    .from("episodes")
    .select("show_date")
    .eq("group_id", group.id)
    .in("status", ["building", "ready", "empty"])
    .order("show_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  let waiting = db
    .from("notes")
    .select("show_date")
    .eq("group_id", group.id)
    .eq("status", "transcribed")
    .lt("show_date", scheduled)
    .order("show_date")
    .limit(1);
  if (last.data) waiting = waiting.gt("show_date", last.data.show_date as string);
  const found = await waiting.maybeSingle();
  return (found.data?.show_date as string | undefined) ?? scheduled;
}
