import { errorResponse } from "@/lib/api-errors";
import { MAX_MEMBERS_PER_GROUP } from "@/lib/limits";
import { requireUser } from "@/lib/server/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Join a group with its invite code. Joining twice is harmless. */
export async function POST(request: Request) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const body = (await request.json().catch(() => ({}))) as { code?: unknown };
    if (typeof body.code !== "string" || !/^[0-9a-f]{32}$/.test(body.code)) {
      return Response.json({ error: "This invite link is not valid", code: "invite_invalid" }, { status: 404 });
    }
    const db = supabaseAdmin();
    const group = await db.from("groups").select("id").eq("invite_code", body.code).maybeSingle();
    if (!group.data) return Response.json({ error: "This invite link is not valid", code: "invite_invalid" }, { status: 404 });
    const groupId = group.data.id as string;

    const profile = await db.from("profiles").select("id").eq("id", session.userId).maybeSingle();
    if (!profile.data) return Response.json({ error: "Set up your name first", code: "need_profile" }, { status: 409 });

    const members = await db.from("memberships").select("user_id").eq("group_id", groupId);
    const already = (members.data ?? []).some((m) => m.user_id === session.userId);
    if (!already) {
      if ((members.data ?? []).length >= MAX_MEMBERS_PER_GROUP) {
        return Response.json({ error: "This group is full", code: "group_full" }, { status: 409 });
      }
      const joined = await db
        .from("memberships")
        .insert({ group_id: groupId, user_id: session.userId, role: "member" });
      if (joined.error) throw new Error(`join failed: ${joined.error.message}`);
    }
    return Response.json({ id: groupId });
  } catch (err) {
    return errorResponse(err);
  }
}
