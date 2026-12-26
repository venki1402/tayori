import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Session = {
  userId: string;
  /**
   * A Supabase client that acts as this user. Row-level security applies,
   * so it can only read what the user is allowed to read. Use it for reads.
   */
  db: SupabaseClient;
};

/**
 * Checks the token the browser sent. Returns the session, or a 401 response
 * to send back. Every endpoint that is not public starts with this.
 */
export async function requireUser(request: Request): Promise<Session | Response> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase environment variables are not set");
  if (!token) return Response.json({ error: "Sign in first", code: "signed_out" }, { status: 401 });

  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  // Asks Supabase Auth whether the token is real and not expired.
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return Response.json({ error: "Sign in first", code: "signed_out" }, { status: 401 });
  return { userId: data.user.id, db };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" && UUID.test(value);

export type Membership = { role: "owner" | "member" };

/** The user's membership of a group, read as the user, or null. */
export async function membership(session: Session, groupId: string): Promise<Membership | null> {
  if (!isUuid(groupId)) return null;
  const { data } = await session.db
    .from("memberships")
    .select("role")
    .eq("group_id", groupId)
    .eq("user_id", session.userId)
    .maybeSingle();
  return (data as Membership | null) ?? null;
}
