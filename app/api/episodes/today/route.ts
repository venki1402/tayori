import { errorResponse } from "@/lib/api-errors";
import { DEMO_GROUP_ID, DEMO_LANGS, MAX_BUILDS_PER_SHOW } from "@/lib/demo";
import { LANGUAGES } from "@/lib/languages";
import { requirePasscode } from "@/lib/guard";
import { istDate } from "@/lib/pipeline/dates";
import type { Manifest } from "@/lib/pipeline/episode";
import { supabaseAdmin } from "@/lib/supabase/admin";

const LINK_SECONDS = 3600;

/** Today's show for the player, with short-lived links to each audio file. */
export async function GET(request: Request) {
  const denied = requirePasscode(request);
  if (denied) return denied;
  try {
    const db = supabaseAdmin();
    const showDate = istDate();
    const asked = new URL(request.url).searchParams.get("lang");
    const lang = DEMO_LANGS.find((l) => l === asked) ?? DEMO_LANGS[0]!;
    const episode = await db
      .from("episodes")
      .select("id, status, build_count")
      .eq("group_id", DEMO_GROUP_ID)
      .eq("show_date", showDate)
      .maybeSingle();
    const notes = await db
      .from("notes")
      .select("id", { count: "exact", head: true })
      .eq("group_id", DEMO_GROUP_ID)
      .eq("show_date", showDate)
      .eq("status", "transcribed");

    const base = {
      showDate,
      lang,
      languages: LANGUAGES.filter((l) => DEMO_LANGS.includes(l.code)),
      noteCount: notes.count ?? 0,
      status: (episode.data?.status as string | undefined) ?? "none",
      rebuildsLeft: Math.max(0, MAX_BUILDS_PER_SHOW - Number(episode.data?.build_count ?? 0)),
    };
    if (episode.data?.status !== "ready") return Response.json(base);

    const variant = await db
      .from("episode_variants")
      .select("manifest")
      .eq("episode_id", episode.data.id)
      .eq("language", lang)
      .maybeSingle();
    const manifest = variant.data?.manifest as Manifest | undefined;
    if (!manifest) return Response.json({ ...base, status: "failed" });

    const paths = [...new Set(manifest.segments.map((s) => s.audio))];
    const signed = await db.storage.from("audio").createSignedUrls(paths, LINK_SECONDS);
    if (signed.error) throw new Error(`signing failed: ${signed.error.message}`);
    const urlByPath = new Map(signed.data.map((s) => [s.path, s.signedUrl]));

    return Response.json({
      ...base,
      segments: manifest.segments.map((s) =>
        s.type === "host"
          ? { type: "host", text: s.text, url: urlByPath.get(s.audio) }
          : { type: "clip", speaker: s.speaker, seconds: s.end, url: urlByPath.get(s.audio) },
      ),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
