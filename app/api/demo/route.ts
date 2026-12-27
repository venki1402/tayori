import { errorResponse } from "@/lib/api-errors";
import { GUEST_NAME, isDemoKind } from "@/lib/demo";
import { isLang } from "@/lib/languages";
import { requireUser } from "@/lib/server/auth";
import { availableDemos, copyDemo } from "@/lib/server/demo";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Which demos the home page can offer. Public: it says only which kinds exist. */
export async function GET() {
  try {
    return Response.json({ kinds: await availableDemos() });
  } catch (err) {
    return errorResponse(err);
  }
}

/**
 * "Hear a demo": gives the visitor their own copy of a seeded group and
 * answers with its id. A visitor with no profile becomes "Guest", listening
 * in the language their browser asked for. Makes no Sarvam call.
 */
export async function POST(request: Request) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const body = (await request.json().catch(() => ({}))) as { kind?: unknown; lang?: unknown };
    if (!isDemoKind(body.kind)) {
      return Response.json({ error: "That demo does not exist", code: "no_demo" }, { status: 404 });
    }
    const db = supabaseAdmin();
    const profile = await db.from("profiles").select("id").eq("id", session.userId).maybeSingle();
    if (!profile.data) {
      const lang = isLang(body.lang) ? body.lang : "en-IN";
      const made = await db
        .from("profiles")
        .upsert(
          { id: session.userId, display_name: GUEST_NAME, speak_lang: lang, listen_lang: lang },
          { onConflict: "id", ignoreDuplicates: true },
        );
      if (made.error) throw new Error(`guest profile failed: ${made.error.message}`);
    }

    const copy = await copyDemo(body.kind, session.userId);
    if ("refused" in copy) {
      return copy.refused === "no_demo"
        ? Response.json({ error: "That demo does not exist", code: "no_demo" }, { status: 404 })
        : Response.json({ error: "The demo is busy today. Come back tomorrow.", code: "demo_busy" }, { status: 429 });
    }
    return Response.json({ id: copy.id });
  } catch (err) {
    return errorResponse(err);
  }
}
