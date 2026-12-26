import { isLang } from "@/lib/languages";
import { isGroupType } from "@/lib/pipeline/persona";
import { pickQuestion } from "@/lib/questions";
import { isMock, translate } from "@/lib/sarvam";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * The question for a group's show, in the asker's language. The English
 * question is fixed in daily_prompts the first time anyone sees it, and each
 * translation is made once by Mayura and reused by every group.
 */
export async function questionFor(
  group: { id: string; type: string },
  showDate: string,
  language: string,
): Promise<string> {
  const db = supabaseAdmin();
  const type = isGroupType(group.type) ? group.type : "family";

  let english = (
    await db
      .from("daily_prompts")
      .select("question")
      .eq("group_id", group.id)
      .eq("show_date", showDate)
      .maybeSingle()
  ).data?.question as string | undefined;
  if (!english) {
    english = pickQuestion(type, group.id, showDate);
    await db
      .from("daily_prompts")
      .upsert(
        { group_id: group.id, show_date: showDate, question: english },
        { onConflict: "group_id,show_date", ignoreDuplicates: true },
      );
  }
  if (!isLang(language) || language === "en-IN") return english;

  const cached = await db
    .from("prompt_translations")
    .select("text")
    .eq("question", english)
    .eq("language", language)
    .maybeSingle();
  if (cached.data?.text) return cached.data.text as string;

  try {
    const text = await translate(
      { text: english, from: "en-IN", to: language, mode: "formal" },
      { ref: `question:${language}` },
    );
    // This table is shared by every group, so a mock run must not fill it.
    if (!isMock()) {
      await db
        .from("prompt_translations")
        .upsert({ question: english, language, text }, { onConflict: "question,language", ignoreDuplicates: true });
    }
    return text;
  } catch {
    // The question is a nicety. If it cannot be translated, show it in English.
    return english;
  }
}
