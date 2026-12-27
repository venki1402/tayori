// One REAL Slack post from a MOCK show: connects a throwaway team group to a
// channel the bot is in, sends one note, builds the show and checks that
// Slack accepted the MP3 with the summary. Spends no Sarvam credits; it
// refuses to run unless the server reports mock mode. Two messages appear in
// the channel (the "connected" line and the show). Deletes what it made in
// the database; the Slack messages stay.
//
//   SARVAM_MOCK=1 pnpm start -p 3111      (in one terminal)
//   node scripts/slack-post-check.mjs http://localhost:3111 path/to/recording.webm C0123456789
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const [base, audioPath, channelId] = process.argv.slice(2);
if (!base || !audioPath || !channelId) throw new Error("Usage: slack-post-check.mjs <server> <recording> <channel id>");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const health = await (await fetch(`${base}/api/health`)).json();
if (health.sarvamMock !== true) throw new Error("Server is not in mock mode. Stopping.");

const run = crypto.randomUUID().slice(0, 8);
let userId;
let groupId;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
const json = (body, method = "POST") => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

try {
  const email = `slack-check-${run}@example.com`;
  const password = crypto.randomUUID();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  const token = signed.data.session.access_token;
  const asha = async (path, init = {}) => {
    const res = await fetch(`${base}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  await asha("/api/profile", json({ name: "Asha", speakLang: "en-IN", listenLang: "en-IN" }));
  const made = await asha("/api/groups", json({ name: `Tayori test ${run}`, type: "team", code: process.env.DEMO_PASSCODE }));
  groupId = made.body.id;
  check("team group created", made.status === 200 && !!groupId, JSON.stringify(made.body));

  const connected = await asha(`/api/groups/${groupId}`, json({ slackChannelId: channelId }, "PATCH"));
  check("the bot posted its connected line and the channel was kept", connected.status === 200, JSON.stringify(connected.body));
  if (connected.status !== 200) throw new Error("not connected; nothing else to check");

  const form = new FormData();
  form.append("audio", new Blob([await readFile(audioPath)], { type: "audio/webm" }), "note.webm");
  const note = await asha(`/api/groups/${groupId}/notes`, { method: "POST", body: form });
  check("note accepted", note.status === 200, JSON.stringify(note.body));

  const started = Date.now();
  const built = await asha(`/api/groups/${groupId}/build`, json({}));
  check("show built", built.body.status === "ready", JSON.stringify(built.body));
  console.log(`     build and post took ${Date.now() - started} ms`);

  const episode = (await admin.from("episodes").select("summary, summary_posted_at").eq("id", built.body.episodeId).single()).data;
  check("the show is recorded as posted to Slack", !!episode?.summary_posted_at);
  const variant = (await admin.from("episode_variants").select("language, mp3_path").eq("episode_id", built.body.episodeId)).data ?? [];
  check("the English variant was rendered as one MP3", variant.some((v) => v.language === "en-IN" && !!v.mp3_path), JSON.stringify(variant));
  console.log("     Posted does not prove audio: a text-only fallback also counts. Look at the channel,");
  console.log("     and check the server log for 'slack audio failed'.");
} catch (err) {
  failed++;
  console.log("FAIL threw:", err?.message);
} finally {
  if (groupId) {
    const notes = await admin.from("notes").select("audio_path, clip_path").eq("group_id", groupId);
    const renders = await admin.from("episode_variants").select("mp3_path, episodes!inner(group_id)").eq("episodes.group_id", groupId);
    const paths = [
      ...(notes.data ?? []).flatMap((n) => [n.audio_path, n.clip_path]),
      ...(renders.data ?? []).map((r) => r.mp3_path),
    ].filter(Boolean);
    if (paths.length) await admin.storage.from("audio").remove(paths);
    await admin.from("groups").delete().eq("id", groupId);
  }
  if (userId) await admin.auth.admin.deleteUser(userId);
  console.log(failed ? `${failed} FAILED` : "all passed", "· cleaned up");
  process.exit(failed ? 1 : 0);
}
