import { errorResponse } from "@/lib/api-errors";
import { membership, requireUser } from "@/lib/server/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** My own settings in this group: whether the host may say I was missed. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/groups/[id]/me">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    if (!(await membership(session, id))) {
      return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });
    }
    const body = (await request.json().catch(() => ({}))) as { missedMentionPaused?: unknown };
    if (typeof body.missedMentionPaused !== "boolean") {
      return Response.json({ error: "On or off" }, { status: 400 });
    }
    // Scoped to the caller's own row by the verified user id.
    const { error } = await supabaseAdmin()
      .from("memberships")
      .update({ missed_mention_paused: body.missedMentionPaused })
      .eq("group_id", id)
      .eq("user_id", session.userId);
    if (error) throw new Error(`membership update failed: ${error.message}`);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
