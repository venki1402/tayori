import type { Lang } from "@/lib/languages";

// Phase 1 has no sign-in: one seeded group, three seeded members, one
// language. scripts/seed-demo.mjs creates these rows. Replaced in phase 2.
export const DEMO_GROUP_ID = "00000000-0000-4000-8000-000000000001";
export const DEMO_LANG: Lang = "te-IN";

/** One host voice per language. Chosen by ear; see docs/decisions.md. */
export const HOST_VOICE: Partial<Record<Lang, string>> = {
  "te-IN": "kavitha_te_conversation",
};

/** First build plus three rebuilds per show. */
export const MAX_BUILDS_PER_SHOW = 4;
