import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { dueShows, lookbackStart } from "@/lib/pipeline/due";
import { buildEpisode, groupLanguages } from "@/lib/pipeline/episode";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 300;

function authorised(request: Request): boolean {
  const expected = process.env.CRON_SECRET ?? "";
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  if (!expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Called every 5 minutes by pg_cron in Supabase. Finds the shows whose
 * cut-off has passed and builds them. It answers straight away and does the
 * building afterwards, because the caller only waits a few seconds. A run
 * that is cut short leaves shows it had not started for the next run, and
 * the one it was building is picked up again once its claim has gone stale.
 */
export async function POST(request: Request) {
  if (!authorised(request)) return Response.json({ error: "Not allowed" }, { status: 401 });

  const db = supabaseAdmin();
  const from = lookbackStart();
  const [groups, notes, episodes] = await Promise.all([
    // Demo templates are never built by the clock, and a visitor's copy is
    // built only when they ask: the schedule must not spend on either.
    db.from("groups").select("id, cutoff_time, time_zone").is("demo_key", null).is("demo_source", null),
    db.from("notes").select("group_id, show_date").eq("status", "transcribed").gte("show_date", from),
    db.from("episodes").select("group_id, show_date, status, build_count, updated_at").gte("show_date", from),
  ]);
  if (groups.error || notes.error || episodes.error) {
    return Response.json({ error: "Could not read the schedule" }, { status: 500 });
  }
  const seen = new Set<string>();
  const shows = (notes.data as { group_id: string; show_date: string }[]).filter((n) => {
    const key = `${n.group_id}|${n.show_date}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
  const due = dueShows({
    groups: groups.data as { id: string; cutoff_time: string; time_zone: string }[],
    shows,
    episodes: episodes.data as { group_id: string; show_date: string; status: string; build_count: number; updated_at: string }[],
  });

  after(async () => {
    // One at a time: each build already sends several requests at once.
    for (const show of due) {
      try {
        await buildEpisode(show.groupId, show.showDate, await groupLanguages(show.groupId));
      } catch (err) {
        console.error(`scheduled build failed: ${err instanceof Error ? err.message : "unknown"}`);
      }
    }
  });
  return Response.json({ due: due.length });
}
