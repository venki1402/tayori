// Deletes today's notes, clips and episode for the demo group. Used after local mock runs, which write to the same database.
// Usage: node scripts/reset-today.mjs
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const GROUP_ID = "00000000-0000-4000-8000-000000000001";
const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

const notes = await admin
  .from("notes")
  .select("id, audio_path, clip_path")
  .eq("group_id", GROUP_ID)
  .eq("show_date", today);
if (notes.error) throw new Error(notes.error.message);

const paths = notes.data.flatMap((n) => [n.audio_path, n.clip_path]).filter(Boolean);

const episodes = await admin.from("episodes").delete().eq("group_id", GROUP_ID).eq("show_date", today).select("id");
const deleted = await admin.from("notes").delete().eq("group_id", GROUP_ID).eq("show_date", today).select("id");
if (paths.length) await admin.storage.from("audio").remove(paths);
console.log(`Removed ${deleted.data?.length ?? 0} notes, ${episodes.data?.length ?? 0} episodes, ${paths.length} files for ${today}.`);
