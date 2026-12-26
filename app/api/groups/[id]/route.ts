import { errorResponse } from "@/lib/api-errors";
import { MAX_BUILDS_PER_SHOW } from "@/lib/limits";
import { currentOpenShow } from "@/lib/server/group";
import { membership, requireUser } from "@/lib/server/auth";

/** Group home: members, who has sent a note for the next show, show status. */
export async function GET(request: Request, ctx: RouteContext<"/api/groups/[id]">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    const mine = await membership(session, id);
    if (!mine) return Response.json({ error: "Group not found" }, { status: 404 });

    // Everything below is read as the member, so row-level security decides.
    const group = await session.db
      .from("groups")
      .select("id, name, type, cutoff_time, time_zone, invite_code")
      .eq("id", id)
      .single();
    if (group.error) throw new Error(`group read failed: ${group.error.message}`);
    const g = group.data as {
      id: string; name: string; type: string; cutoff_time: string; time_zone: string; invite_code: string;
    };
    const openShow = await currentOpenShow(g);

    const [members, notes, latest, open] = await Promise.all([
      session.db
        .from("memberships")
        .select("user_id, role, profiles(display_name, listen_lang)")
        .eq("group_id", id)
        .order("joined_at"),
      session.db
        .from("notes")
        .select("user_id")
        .eq("group_id", id)
        .eq("show_date", openShow)
        .eq("status", "transcribed"),
      session.db
        .from("episodes")
        .select("show_date")
        .eq("group_id", id)
        .eq("status", "ready")
        // Most recently built, not highest date: the two differ when a
        // group's cut-off time has just been changed.
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      session.db
        .from("episodes")
        .select("status, build_count")
        .eq("group_id", id)
        .eq("show_date", openShow)
        .maybeSingle(),
    ]);
    const posted = new Set((notes.data ?? []).map((n) => n.user_id as string));

    return Response.json({
      id: g.id,
      name: g.name,
      type: g.type,
      role: mine.role,
      me: session.userId,
      inviteCode: g.invite_code,
      cutoffTime: g.cutoff_time.slice(0, 5),
      timeZone: g.time_zone,
      openShow: {
        date: openShow,
        noteCount: notes.data?.length ?? 0,
        status: (open.data?.status as string | undefined) ?? "open",
        buildsLeft: Math.max(0, MAX_BUILDS_PER_SHOW - Number(open.data?.build_count ?? 0)),
      },
      latestShowDate: (latest.data?.show_date as string | undefined) ?? null,
      members: (members.data ?? []).map((m) => {
        const p = m.profiles as unknown as { display_name: string; listen_lang: string } | null;
        return {
          id: m.user_id,
          name: p?.display_name ?? "",
          listenLang: p?.listen_lang ?? "",
          role: m.role,
          posted: posted.has(m.user_id as string),
        };
      }),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
