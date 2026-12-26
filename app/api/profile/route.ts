import { errorResponse } from "@/lib/api-errors";
import { isLang } from "@/lib/languages";
import { requireUser } from "@/lib/server/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Set up or change my name and languages. */
export async function POST(request: Request) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (name.length < 1 || name.length > 40) {
      return Response.json({ error: "Enter your name (up to 40 characters)", code: "bad_name" }, { status: 400 });
    }
    if (!isLang(body.speakLang) || !isLang(body.listenLang)) {
      return Response.json({ error: "Pick both languages", code: "bad_languages" }, { status: 400 });
    }
    // The row's id is taken from the verified token, never from the body.
    const { error } = await supabaseAdmin().from("profiles").upsert({
      id: session.userId,
      display_name: name,
      speak_lang: body.speakLang,
      listen_lang: body.listenLang,
    });
    if (error) throw new Error(`profile write failed: ${error.message}`);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
