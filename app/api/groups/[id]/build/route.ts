import { errorResponse } from "@/lib/api-errors";
import { buildEpisode, groupLanguages } from "@/lib/pipeline/episode";
import { membership, requireUser } from "@/lib/server/auth";
import { currentOpenShow } from "@/lib/server/group";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 300;

/**
 * The owner closes a show now instead of waiting for the cut-off.
 * With { date } it rebuilds that existing show; without, it closes the
 * show that is currently collecting notes.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/groups/[id]/build">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    const mine = await membership(session, id);
    if (!mine) return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });
    if (mine.role !== "owner") {
      return Response.json({ error: "Only the group's owner can close the show", code: "owner_only" }, { status: 403 });
    }
    const body = (await request.json().catch(() => ({}))) as { date?: unknown };
    const rebuild = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date);

    const group = await supabaseAdmin()
      .from("groups")
      .select("id, cutoff_time, time_zone")
      .eq("id", id)
      .single();
    if (group.error) throw new Error(`group read failed: ${group.error.message}`);
    const showDate = rebuild
      ? (body.date as string)
      : await currentOpenShow(group.data as { id: string; cutoff_time: string; time_zone: string });

    const result = await buildEpisode(id, showDate, await groupLanguages(id), { force: rebuild });
    return Response.json({ ...result, showDate });
  } catch (err) {
    return errorResponse(err);
  }
}
