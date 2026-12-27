// End-to-end check of "Hear a demo" against a locally running server in
// MOCK mode. It needs the mock demo groups, made by
// `pnpm dlx tsx scripts/seed-demo.ts`. Two throwaway visitors each take a
// copy; the script checks what they can hear and do, and what stops them,
// then deletes the visitors and their copies. It refuses to run unless the
// server reports mock mode, so it cannot spend.
//
//   SARVAM_MOCK=1 pnpm start -p 3111      (in one terminal)
//   node scripts/e2e-demo-mock.mjs http://localhost:3111
import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import ffmpegPath from "ffmpeg-static";

process.loadEnvFile(".env.local");
const base = process.argv[2];
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

// Nothing here may wait for ever.
const plainFetch = globalThis.fetch;
globalThis.fetch = (input, init = {}) => plainFetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(120_000) });

const health = await (await fetch(`${base}/api/health`)).json();
if (health.sarvamMock !== true) throw new Error("Server is not in mock mode. Stopping.");

const run = crypto.randomUUID().slice(0, 8);
const users = [];
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
const json = (body) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** A signed-in visitor with no profile, as someone is after their first tap. */
async function visitor(label) {
  const email = `e2e-demo-${run}-${label}@example.com`;
  const password = crypto.randomUUID();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  users.push(created.data.user.id);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  const token = signed.data.session.access_token;
  const call = async (path, init = {}) => {
    const res = await fetch(`${base}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  return Object.assign(call, { id: created.data.user.id });
}

/** Six seconds of tone as an MP3: a stand-in for a recording. */
async function recording() {
  const out = join(tmpdir(), `tayori-e2e-${run}.mp3`);
  await promisify(execFile)(ffmpegPath, ["-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-ac", "1", "-b:a", "48k", out]);
  const bytes = await readFile(out);
  await rm(out);
  return bytes;
}
const send = (who, groupId, bytes) => {
  const form = new FormData();
  form.append("audio", new Blob([bytes], { type: "audio/mpeg" }), "note.mp3");
  return who(`/api/groups/${groupId}/notes`, { method: "POST", body: form });
};

try {
  const offered = await (await fetch(`${base}/api/demo`)).json();
  check("the three demos are offered", ["family", "friends", "team"].every((k) => offered.kinds?.includes(k)), JSON.stringify(offered.kinds));

  const template = (await admin.from("groups").select("id").eq("demo_key", "mock-family").single()).data;
  const count = async (table, groupId) => (await admin.from(table).select("id", { count: "exact", head: true }).eq("group_id", groupId)).count;
  const before = { notes: await count("notes", template.id), episodes: await count("episodes", template.id) };

  // ---- One tap.
  const a = await visitor("a");
  const b = await visitor("b");
  const tapped = Date.now();
  const first = await a("/api/demo", json({ kind: "family", lang: "ta-IN" }));
  check("a visitor with no profile gets a copy", first.status === 200 && !!first.body.id, `${first.status}, ${Date.now() - tapped} ms`);
  const groupId = first.body.id;
  const me = await a("/api/me");
  check("they are Guest, listening in the language their browser asked for", me.body.profile?.name === "Guest" && me.body.profile?.listenLang === "ta-IN");
  const again = await a("/api/demo", json({ kind: "family", lang: "ta-IN" }));
  check("asking again gives the same copy", again.body.id === groupId);
  check("an unknown demo is refused", (await a("/api/demo", json({ kind: "school" }))).status === 404);

  const group = (await a(`/api/groups/${groupId}`)).body;
  check("the copy is theirs: owner, marked as a demo, give-to-get off", group.role === "owner" && group.demo === true && group.giveToGet === false);
  check("the seeded members are in it", group.members?.length === 5, `${group.members?.length}`);
  check("three notes are waiting in the open show", group.openShow?.noteCount === 3, `${group.openShow?.noteCount}`);
  check("there are two earlier shows behind the latest", group.earlierShows === 2, `${group.earlierShows}`);
  const dayBefore = new Date(`${group.openShow.date}T00:00:00Z`);
  dayBefore.setUTCDate(dayBefore.getUTCDate() - 1);
  check("the latest show is dated the day before the open one", group.latestShowDate === dayBefore.toISOString().slice(0, 10), `${group.latestShowDate} / ${group.openShow?.date}`);

  // ---- Listening, with no note sent.
  const asked = Date.now();
  const show = (await a(`/api/groups/${groupId}/show`)).body.show;
  check("the latest show plays without recording first", show && show.locked === false && show.segments?.length > 0, `${Date.now() - asked} ms`);
  check("it is in their language", show?.lang === "ta-IN" && show?.inMyLanguage === true, show?.lang);
  check("it cannot be remade", show?.rebuildsLeft === 0, `${show?.rebuildsLeft}`);
  const audio = await fetch(show.segments[0].url);
  check("its audio downloads", audio.status === 200 && Number(audio.headers.get("content-length")) > 500);
  const clip = show.segments.find((s) => s.type === "clip");
  check("its clips point at the copy's own notes", !!clip && (await admin.from("notes").select("group_id").eq("id", clip.noteId).single()).data?.group_id === groupId);
  const text = await a(`/api/groups/${groupId}/notes/${clip.noteId}/text`);
  check("a clip can be read", text.status === 200 && typeof text.body.text === "string", `${text.status}`);

  await a("/api/profile", json({ name: "Guest", speakLang: "ta-IN", listenLang: "od-IN" }));
  const odia = (await a(`/api/groups/${groupId}/show`)).body.show;
  check("switching the listening language switches the show", odia?.lang === "od-IN" && odia?.inMyLanguage === true, odia?.lang);
  const earlier = (await a(`/api/groups/${groupId}/shows`)).body;
  const oldest = earlier.earlier?.at(-1);
  const old = (await a(`/api/groups/${groupId}/show?date=${oldest}`)).body.show;
  check("an earlier show plays, in the language it has", old?.locked === false && old?.inMyLanguage === false, `${oldest} ${old?.lang}`);

  // ---- Somebody else.
  check("another visitor cannot open this copy", (await b(`/api/groups/${groupId}`)).status === 404);
  check("or play its show", (await b(`/api/groups/${groupId}/show`)).status === 404);
  const theirs = await b("/api/demo", json({ kind: "family" }));
  check("they get a copy of their own", theirs.status === 200 && theirs.body.id !== groupId);
  check("a visitor cannot read the template", (await a(`/api/groups/${template.id}`)).status === 404);

  // ---- The schedule. The second visitor's copy is made to look overdue:
  // its newest show is removed and its waiting notes moved onto that day,
  // whose cut-off has passed. For an ordinary group the schedule would now
  // build it (scripts/e2e-mock.mjs checks that). For a copy it must not.
  const other = theirs.body.id;
  const overdue = group.latestShowDate;
  await admin.from("episodes").delete().eq("group_id", other).eq("show_date", overdue);
  await admin.from("notes").update({ show_date: overdue }).eq("group_id", other).eq("show_date", group.openShow.date);
  const cron = await fetch(`${base}/api/cron/build-due`, { method: "POST", headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
  check("the schedule runs", cron.status === 200, `${cron.status}`);
  await new Promise((done) => setTimeout(done, 8000));
  const snuck = await admin.from("episodes").select("id, status").eq("group_id", other).eq("show_date", overdue);
  check("the schedule does not build a visitor's copy", (snuck.data ?? []).length === 0, JSON.stringify(snuck.data));

  // ---- Recording, and the limits.
  const bytes = await recording();
  const sent = [];
  for (let i = 0; i < 4; i++) sent.push(await send(a, groupId, bytes));
  check("three notes are accepted", sent.slice(0, 3).every((r) => r.status === 200), sent.map((r) => r.status).join(","));
  check("the fourth is refused", sent[3].status === 429 && sent[3].body.code === "demo_notes_limit", `${sent[3].status} ${sent[3].body.code}`);
  check("the notes went into the open show beside the waiting ones", sent[0].body.showDate === group.openShow.date);

  const built = await a(`/api/groups/${groupId}/build`, json({}));
  check("the visitor closes the show themselves", built.body.status === "ready", JSON.stringify(built.body));
  const mine = (await a(`/api/groups/${groupId}/show`)).body.show;
  check("the new show is the latest and has their voice in it", mine?.date === group.openShow.date && mine.segments.filter((s) => s.type === "clip").length === 6, `${mine?.date} ${mine?.segments?.filter((s) => s.type === "clip").length}`);
  const variants = await admin.from("episode_variants").select("language, episodes!inner(group_id, show_date)").eq("episodes.group_id", groupId).eq("episodes.show_date", group.openShow.date);
  check("it was made in one language only, the visitor's", variants.data?.length === 1 && variants.data[0].language === "od-IN", JSON.stringify(variants.data?.map((v) => v.language)));
  const remade = await a(`/api/groups/${groupId}/build`, json({ date: group.openShow.date }));
  check("one remake is allowed", remade.body.status === "ready", JSON.stringify(remade.body));
  const third = await a(`/api/groups/${groupId}/build`, json({ date: group.openShow.date }));
  check("a third build is refused", third.body.status === "limit", JSON.stringify(third.body));
  const copied = await a(`/api/groups/${groupId}/build`, json({ date: group.latestShowDate }));
  check("a copied show cannot be remade", copied.body.status === "limit", JSON.stringify(copied.body));

  check("the template is untouched", (await count("notes", template.id)) === before.notes && (await count("episodes", template.id)) === before.episodes);
} catch (err) {
  failed++;
  console.log("FAIL threw:", err?.message);
} finally {
  // The visitors' copies, the files of the notes they sent, then the visitors.
  const copies = users.length ? ((await admin.from("groups").select("id").in("created_by", users).not("demo_source", "is", null)).data ?? []) : [];
  const ids = copies.map((g) => g.id);
  if (ids.length) {
    const notes = (await admin.from("notes").select("audio_path, clip_path").in("group_id", ids).is("copied_from", null)).data ?? [];
    const paths = notes.flatMap((n) => [n.audio_path, n.clip_path]).filter(Boolean);
    if (paths.length) await admin.storage.from("audio").remove(paths);
    await admin.from("groups").delete().in("id", ids);
  }
  for (const id of users) await admin.auth.admin.deleteUser(id);
  console.log(`cleaned up ${ids.length} copies and ${users.length} visitors`);
  console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}
