import { errorResponse } from "@/lib/api-errors";
import { isLang } from "@/lib/languages";
import { clipText } from "@/lib/pipeline/clip-text";
import { TRANSLATE_MAX_CHARS, translate, type Word } from "@/lib/sarvam";
import { isUuid, membership, requireUser } from "@/lib/server/auth";
import { showFor } from "@/lib/server/show";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 30;

/**
 * What was said in a clip, in my listening language. Translated with Mayura
 * the first time anyone asks in that language, then served from the table.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/groups/[id]/notes/[noteId]/text">,
) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id, noteId } = await ctx.params;
    if (!isUuid(noteId) || !(await membership(session, id))) {
      return Response.json({ error: "Not found", code: "not_found" }, { status: 404 });
    }
    // Members cannot read what was said from the database themselves, so
    // this is read with the server's key and the rules are applied here:
    // the note is in this group, was not removed, and was not withheld
    // (unless it is the member's own).
    const admin = supabaseAdmin();
    const [note, profile] = await Promise.all([
      admin
        .from("notes")
        .select("user_id, show_date, safe_to_air, transcript, words, language, clip_start, clip_end, copied_from")
        .eq("id", noteId)
        .eq("group_id", id)
        .neq("status", "removed")
        .maybeSingle(),
      admin.from("profiles").select("listen_lang").eq("id", session.userId).single(),
    ]);
    const notFound = () => Response.json({ error: "Not found", code: "not_found" }, { status: 404 });
    if (!note.data?.transcript) return notFound();
    const own = note.data.user_id === session.userId;
    if (!own) {
      if (note.data.safe_to_air === false) return notFound();
      // Give-to-get and the join boundary cover the words as well as the
      // audio: someone else's clip can be read only by a member who may
      // play the show it aired in.
      const show = await showFor(session, id, note.data.show_date as string);
      const airs =
        show.state === "open" &&
        show.manifest.segments.some((s) => s.type === "clip" && s.note_id === noteId);
      if (!airs) return notFound();
    }

    const original = clipText(
      note.data.transcript as string,
      note.data.words as Word[] | null,
      note.data.clip_start === null ? null : Number(note.data.clip_start),
      note.data.clip_end === null ? null : Number(note.data.clip_end),
      TRANSLATE_MAX_CHARS,
    );
    const from = note.data.language;
    const to = profile.data?.listen_lang;
    if (!isLang(from) || !isLang(to) || from === to) {
      return Response.json({ text: original, translated: false });
    }
    // A copied demo note shares its original's translations, so a clip is
    // translated once for every visitor, not once for each copy.
    const sourceId = (note.data.copied_from as string | null) ?? noteId;
    const hit = await admin
      .from("note_translations")
      .select("text")
      .eq("note_id", sourceId)
      .eq("language", to)
      .maybeSingle();
    if (hit.data) return Response.json({ text: hit.data.text, original, translated: true });

    const text = await translate({ text: original, from, to }, { ref: `note:${sourceId}:translate:${to}` });
    // If two listeners asked at once, the second write is simply ignored.
    await admin
      .from("note_translations")
      .upsert({ note_id: sourceId, language: to, text }, { onConflict: "note_id,language", ignoreDuplicates: true });
    return Response.json({ text, original, translated: true });
  } catch (err) {
    return errorResponse(err);
  }
}
