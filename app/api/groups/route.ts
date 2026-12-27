import { timingSafeEqual } from "node:crypto";
import { errorResponse } from "@/lib/api-errors";
import { MAX_GROUPS_PER_OWNER } from "@/lib/limits";
import { requireUser } from "@/lib/server/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

const TYPES = ["family", "friends", "team"];

function codeMatches(given: unknown): boolean {
  const expected = process.env.DEMO_PASSCODE ?? "";
  if (!expected || typeof given !== "string") return false;
  const a = Buffer.from(given.trim());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Create a group. Needs the creation code, because a group can spend
 * credits. Joining an existing group by invite link needs no code.
 */
export async function POST(request: Request) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (!codeMatches(body.code)) {
      return Response.json({ error: "That creation code is not right", code: "bad_code" }, { status: 403 });
    }
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 60) {
      return Response.json({ error: "Name the group (up to 60 characters)", code: "bad_group_name" }, { status: 400 });
    }
    const type = TYPES.includes(body.type as string) ? (body.type as string) : "family";

    const db = supabaseAdmin();
    const profile = await db.from("profiles").select("id").eq("id", session.userId).maybeSingle();
    if (!profile.data) return Response.json({ error: "Set up your name first", code: "need_profile" }, { status: 409 });

    const owned = await db
      .from("groups")
      .select("id", { count: "exact", head: true })
      .eq("created_by", session.userId)
      // Demo copies are not groups the visitor created.
      .is("demo_source", null);
    if ((owned.count ?? 0) >= MAX_GROUPS_PER_OWNER) {
      return Response.json(
        { error: `You can create up to ${MAX_GROUPS_PER_OWNER} groups`, code: "groups_limit" },
        { status: 429 },
      );
    }

    const group = await db
      .from("groups")
      // Give-to-get suits family and friends; a team starts with it off.
      .insert({ name, type, created_by: session.userId, give_to_get: type !== "team" })
      .select("id")
      .single();
    if (group.error) throw new Error(`group insert failed: ${group.error.message}`);
    const member = await db
      .from("memberships")
      .insert({ group_id: group.data.id, user_id: session.userId, role: "owner" });
    if (member.error) throw new Error(`membership insert failed: ${member.error.message}`);
    return Response.json({ id: group.data.id });
  } catch (err) {
    return errorResponse(err);
  }
}
