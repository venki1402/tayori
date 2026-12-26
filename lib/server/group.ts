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

/** The show that a note sent now will air in. */
export async function currentOpenShow(group: Schedule & { id: string }): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);
  return openShowDate(group, await closedShowDates(group.id, today));
}
