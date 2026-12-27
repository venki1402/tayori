import { errorResponse } from "@/lib/api-errors";
import { isLang } from "@/lib/languages";
import { DEMO_BUILDS_PER_COPY } from "@/lib/limits";
import { buildEpisode, groupLanguages } from "@/lib/pipeline/episode";
import { demoBuildsUsed, demoDayIsFull } from "@/lib/server/demo";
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
      .select("id, cutoff_time, time_zone, demo_source")
      .eq("id", id)
      .single();
    if (group.error) throw new Error(`group read failed: ${group.error.message}`);
    const g = group.data as { id: string; cutoff_time: string; time_zone: string; demo_source: string | null };
    const showDate = rebuild ? (body.date as string) : await currentOpenShow(g);

    let langs = await groupLanguages(id);
    if (g.demo_source) {
      // A demo copy: a few shows each, a ceiling for the whole site, and one
      // language, the visitor's own. The seeded members' languages are not
      // paid for again.
      const used = await demoBuildsUsed(id);
      if (used.copy >= DEMO_BUILDS_PER_COPY) return Response.json({ status: "limit", showDate });
      if (demoDayIsFull(used)) {
        return Response.json(
          { error: "The demo has made all its shows for today. Come back tomorrow.", code: "demo_busy" },
          { status: 429 },
        );
      }
      const profile = await supabaseAdmin().from("profiles").select("listen_lang").eq("id", session.userId).single();
      if (isLang(profile.data?.listen_lang)) langs = [profile.data.listen_lang];
    }

    const result = await buildEpisode(id, showDate, langs, { force: rebuild });
    return Response.json({ ...result, showDate });
  } catch (err) {
    return errorResponse(err);
  }
}
