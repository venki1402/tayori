import { errorResponse } from "@/lib/api-errors";
import { requireUser } from "@/lib/server/auth";

/** Who am I: my profile (if set up) and my groups. Read as the user. */
export async function GET(request: Request) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const [profile, groups] = await Promise.all([
      session.db
        .from("profiles")
        .select("display_name, speak_lang, listen_lang")
        .eq("id", session.userId)
        .maybeSingle(),
      session.db
        .from("memberships")
        .select("role, groups(id, name, type)")
        .eq("user_id", session.userId)
        .order("joined_at"),
    ]);
    return Response.json({
      profile: profile.data
        ? {
            name: profile.data.display_name,
            speakLang: profile.data.speak_lang,
            listenLang: profile.data.listen_lang,
          }
        : null,
      groups: (groups.data ?? []).map((m) => {
        const g = m.groups as unknown as { id: string; name: string; type: string };
        return { id: g.id, name: g.name, type: g.type, role: m.role };
      }),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
