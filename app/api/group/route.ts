import { errorResponse } from "@/lib/api-errors";
import { DEMO_GROUP_ID, DEMO_LANGS } from "@/lib/demo";
import { LANGUAGES } from "@/lib/languages";
import { requirePasscode } from "@/lib/guard";
import { istDate } from "@/lib/pipeline/dates";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** The demo group: who is in it and who has posted today. */
export async function GET(request: Request) {
  const denied = requirePasscode(request);
  if (denied) return denied;
  try {
    const db = supabaseAdmin();
    const showDate = istDate();
    const [group, members, notes, episode] = await Promise.all([
      db.from("groups").select("name").eq("id", DEMO_GROUP_ID).maybeSingle(),
      db
        .from("memberships")
        .select("user_id, role, profiles(display_name)")
        .eq("group_id", DEMO_GROUP_ID)
        .order("joined_at"),
      db
        .from("notes")
        .select("user_id")
        .eq("group_id", DEMO_GROUP_ID)
        .eq("show_date", showDate)
        .eq("status", "transcribed"),
      db
        .from("episodes")
        .select("status")
        .eq("group_id", DEMO_GROUP_ID)
        .eq("show_date", showDate)
        .maybeSingle(),
    ]);
    if (!group.data) {
      return Response.json({ error: "Demo group is not seeded" }, { status: 404 });
    }
    const posted = new Set((notes.data ?? []).map((n) => n.user_id as string));
    return Response.json({
      name: group.data.name,
      showDate,
      languages: LANGUAGES.filter((l) => DEMO_LANGS.includes(l.code)),
      episodeStatus: episode.data?.status ?? "none",
      noteCount: notes.data?.length ?? 0,
      members: (members.data ?? []).map((m) => ({
        id: m.user_id,
        name: (m.profiles as unknown as { display_name: string } | null)?.display_name ?? "",
        role: m.role,
        postedToday: posted.has(m.user_id as string),
      })),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
