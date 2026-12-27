import { errorResponse } from "@/lib/api-errors";
import { membership, requireUser } from "@/lib/server/auth";
import { visibleShows } from "@/lib/server/show";

/**
 * The dates of the shows I can go back to, newest first: the latest and
 * the few before it. Nothing here needs unlocking, so it carries no audio.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/groups/[id]/shows">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    if (!(await membership(session, id))) {
      return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });
    }
    const [latest, ...earlier] = (await visibleShows(session, id)).map((s) => s.date);
    return Response.json({ latest: latest ?? null, earlier });
  } catch (err) {
    return errorResponse(err);
  }
}
