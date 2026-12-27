// End-to-end check of the group flow against a locally running server in
// MOCK mode. Creates two throwaway members and a group in the real Supabase
// project, runs the whole flow over HTTP, then deletes everything it made.
// It refuses to run unless the server reports mock mode, so it cannot spend.
//
//   SARVAM_MOCK=1 pnpm start -p 3111      (in one terminal)
//   node scripts/e2e-mock.mjs http://localhost:3111 path/to/recording.webm
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const [base, audioPath] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(url, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const health = await (await fetch(`${base}/api/health`)).json();
if (health.sarvamMock !== true) throw new Error("Server is not in mock mode. Stopping.");

const run = crypto.randomUUID().slice(0, 8);
const users = [];
let groupId;
let otherGroupId;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};

async function member(label) {
  const email = `e2e-${run}-${label}@example.com`;
  const password = crypto.randomUUID();
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw created.error;
  users.push(created.data.user.id);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  const token = signed.data.session.access_token;
  return async (path, init = {}) => {
    const res = await fetch(`${base}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
}
const json = (body) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

try {
  const audio = new Blob([await readFile(audioPath)], { type: "audio/webm" });
  const note = () => { const f = new FormData(); f.append("audio", audio, "note.webm"); return { method: "POST", body: f }; };
  const asha = await member("a");
  const ben = await member("b");
  const outsider = await member("c");

  check("no token is refused", (await fetch(`${base}/api/me`)).status === 401);
  check("new member has no profile", (await asha("/api/me")).body.profile === null);
  check("create group needs a profile", (await asha("/api/groups", json({ name: "x", code: process.env.DEMO_PASSCODE }))).status === 409);
  check("profile rejects a bad language", (await asha("/api/profile", json({ name: "Asha", speakLang: "xx", listenLang: "te-IN" }))).status === 400);
  check("profile saves", (await asha("/api/profile", json({ name: "Asha", speakLang: "te-IN", listenLang: "te-IN" }))).status === 200);
  check("create group needs the code", (await asha("/api/groups", json({ name: "E2E", code: "wrong" }))).status === 403);
  const made = await asha("/api/groups", json({ name: `E2E ${run}`, type: "family", code: process.env.DEMO_PASSCODE }));
  groupId = made.body.id;
  check("group created", made.status === 200 && !!groupId);

  const home = await asha(`/api/groups/${groupId}`);
  check("owner sees the group", home.status === 200 && home.body.role === "owner" && home.body.members.length === 1);
  const code = home.body.inviteCode;
  const invite = await (await fetch(`${base}/api/invites/${code}`)).json();
  check("invite shows group and inviter", invite.name === `E2E ${run}` && invite.invitedBy === "Asha");
  check("bad invite is 404", (await fetch(`${base}/api/invites/${"0".repeat(32)}`)).status === 404);

  check("outsider cannot read the group", (await outsider(`/api/groups/${groupId}`)).status === 404);
  check("outsider cannot post a note", (await outsider(`/api/groups/${groupId}/notes`, note())).status === 404);
  check("outsider cannot read the show", (await outsider(`/api/groups/${groupId}/show`)).status === 404);

  check("join needs a profile", (await ben("/api/groups/join", json({ code }))).status === 409);
  await ben("/api/profile", json({ name: "Ben", speakLang: "en-IN", listenLang: "en-IN" }));
  check("join works", (await ben("/api/groups/join", json({ code }))).body.id === groupId);
  check("joining twice is harmless", (await ben("/api/groups/join", json({ code }))).status === 200);
  check("two members now", (await ben(`/api/groups/${groupId}`)).body.members.length === 2);

  // Cara joins before the show but will not send a note for it.
  const cara = await member("d");
  await cara("/api/profile", json({ name: "Cara", speakLang: "hi-IN", listenLang: "en-IN" }));
  check("a third member joins", (await cara("/api/groups/join", json({ code }))).status === 200);

  const n1 = await asha(`/api/groups/${groupId}/notes`, note());
  const n2 = await ben(`/api/groups/${groupId}/notes`, note());
  check("both notes accepted", n1.status === 200 && n2.status === 200, `${n1.status} ${n2.status} ${n1.body.error ?? ""}`);
  const mid = (await asha(`/api/groups/${groupId}`)).body;
  check("the two who sent are marked as sent", mid.members.filter((m) => m.posted).length === 2 && mid.openShow.noteCount === 2);
  const firstShow = mid.openShow.date;

  check("home shows a question in each member's language", typeof mid.openShow.question === "string" && mid.openShow.question.length > 5 && (await ben(`/api/groups/${groupId}`)).body.openShow.question.length > 5);
  const patch = (type) => ({ method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ type }) });
  check("member cannot change the group type", (await ben(`/api/groups/${groupId}`, patch("friends"))).status === 403);
  check("a bad group type is refused", (await asha(`/api/groups/${groupId}`, patch("cult"))).status === 400);
  check("owner changes the group type", (await asha(`/api/groups/${groupId}`, patch("friends"))).status === 200 && (await asha(`/api/groups/${groupId}`)).body.type === "friends");

  // A note Prism kept out: only its sender knows, and it does not air.
  const extra = await ben(`/api/groups/${groupId}/notes`, note());
  const benId = (await ben(`/api/groups/${groupId}`)).body.me;
  const benNotes = await admin.from("notes").select("id").eq("group_id", groupId).eq("user_id", benId).order("created_at");
  const withheldId = benNotes.data.at(-1).id;
  await admin.from("notes").update({ safe_to_air: false, score: 99 }).eq("id", withheldId);
  const benView = (await ben(`/api/groups/${groupId}`)).body.openShow;
  const ashaView = (await asha(`/api/groups/${groupId}`)).body.openShow;
  check("a withheld note is not counted", extra.status === 200 && benView.noteCount === 2 && ashaView.noteCount === 2);
  check("only its sender is told", benView.withheld === 1 && ashaView.withheld === 0);
  check("a group-mate cannot read its text", (await asha(`/api/groups/${groupId}/notes/${withheldId}/text`)).status === 404);
  // Asha's note is made the best one, so it should lead the show.
  const ashaId = home.body.me;
  await admin.from("notes").update({ score: 80 }).eq("group_id", groupId).eq("user_id", ashaId);
  await admin.from("notes").update({ score: 20 }).eq("group_id", groupId).eq("user_id", benId).neq("id", withheldId);

  check("member cannot close the show", (await ben(`/api/groups/${groupId}/build`, json({}))).status === 403);
  check("no show before it is built", (await asha(`/api/groups/${groupId}/show`)).body.show === null);
  const built = await asha(`/api/groups/${groupId}/build`, json({}));
  check("owner closes the show", built.body.status === "ready" && built.body.showDate === firstShow, JSON.stringify(built.body));

  const te = (await asha(`/api/groups/${groupId}/show`)).body.show;
  const en = (await ben(`/api/groups/${groupId}/show`)).body.show;
  check("Asha gets Telugu, Ben gets English", te?.lang === "te-IN" && en?.lang === "en-IN" && te.inMyLanguage && en.inMyLanguage);
  const clips = te?.segments.filter((s) => s.type === "clip") ?? [];
  check("show has host lines and the two notes that may air", clips.length === 2 && te.segments[0].type === "host" && !clips.some((c) => c.noteId === withheldId));
  check("the best note leads as the headline", clips[0]?.speaker === "Asha" && clips[0]?.headline === true && clips[1]?.headline === false);
  const media = await fetch(te.segments.find((s) => s.type === "clip").url);
  check("clip link plays", media.status === 200 && media.headers.get("content-type") === "audio/mpeg");
  check("only the owner is offered a rebuild", te.rebuildsLeft === 3 && en.rebuildsLeft === 0);

  // Clip text: Ben listens in English, Asha's note is in Telugu.
  const ashaClip = en.segments.find((s) => s.type === "clip" && s.speaker === "Asha");
  const benClip = en.segments.find((s) => s.type === "clip" && s.speaker === "Ben");
  const t1 = await ben(`/api/groups/${groupId}/notes/${ashaClip.noteId}/text`);
  check("a clip in another language is translated", t1.body.translated === true && t1.body.text.startsWith("[en-IN]"), JSON.stringify(t1.body).slice(0, 80));
  const t2 = await ben(`/api/groups/${groupId}/notes/${ashaClip.noteId}/text`);
  check("the second read comes from the table", t2.body.text === t1.body.text);
  const stored = await admin.from("note_translations").select("language").eq("note_id", ashaClip.noteId);
  check("one translation row is stored", stored.data?.length === 1 && stored.data[0].language === "en-IN");
  check("a clip in my own language is not translated", (await ben(`/api/groups/${groupId}/notes/${benClip.noteId}/text`)).body.translated === false);
  check("outsider cannot read clip text", (await outsider(`/api/groups/${groupId}/notes/${ashaClip.noteId}/text`)).status === 404);

  const n3 = await ben(`/api/groups/${groupId}/notes`, note());
  check("a late note goes to the next show", n3.status === 200 && n3.body.showDate > firstShow, `${firstShow} -> ${n3.body.showDate}`);
  const after = (await asha(`/api/groups/${groupId}`)).body;
  check("next show is open with one note", after.openShow.date === n3.body.showDate && after.openShow.noteCount === 1 && after.latestShowDate === firstShow);

  // Give-to-get: Cara sent nothing for the first show.
  const patchGroup = (who, body) => who(`/api/groups/${groupId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const locked = (await cara(`/api/groups/${groupId}/show`)).body.show;
  check("the show is locked for someone who gave nothing, with no audio", locked?.locked === true && locked.segments === undefined);
  check("a member cannot switch give-to-get off", (await patchGroup(cara, { giveToGet: false })).status === 403);
  await patchGroup(asha, { giveToGet: false });
  check("it opens when the owner switches give-to-get off", (await cara(`/api/groups/${groupId}/show`)).body.show?.locked === false);
  await patchGroup(asha, { giveToGet: true });
  check("and locks again when it is switched back on", (await cara(`/api/groups/${groupId}/show`)).body.show?.locked === true);
  const dan = await member("e");
  await dan("/api/profile", json({ name: "Dan", speakLang: "en-IN", listenLang: "en-IN" }));
  await dan("/api/groups/join", json({ code }));
  check("someone who joined after the show was built is locked too", (await dan(`/api/groups/${groupId}/show`)).body.show?.locked === true);
  check("and a locked member cannot read a clip's text either", (await cara(`/api/groups/${groupId}/notes/${ashaClip.noteId}/text`)).status === 404);
  check("sending a note unlocks it", (await cara(`/api/groups/${groupId}/notes`, note())).status === 200 && (await cara(`/api/groups/${groupId}/show`)).body.show?.locked === false);

  // Streak: 2 of 3 members gave to the first show.
  const counts = (await admin.from("episodes").select("streak, contributor_count, member_count").eq("group_id", groupId).eq("show_date", firstShow).single()).data;
  check("the first show starts a streak of 1", counts.streak === 1 && counts.contributor_count === 2 && counts.member_count === 3 && (await asha(`/api/groups/${groupId}`)).body.streak === 1, JSON.stringify(counts));

  // Who we missed: a member can switch it off for themselves.
  const pause = await cara(`/api/groups/${groupId}/me`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ missedMentionPaused: true }) });
  check("a member can stop the host naming them", pause.status === 200 && (await cara(`/api/groups/${groupId}`)).body.missedMentionPaused === true && (await asha(`/api/groups/${groupId}`)).body.missedMentionPaused === false);

  // Call-in: Ben answers Asha's clip by voice.
  const replyForm = (to) => { const f = new FormData(); f.append("audio", audio, "note.webm"); f.append("replyTo", to); return { method: "POST", body: f }; };
  const reply = await ben(`/api/groups/${groupId}/notes`, replyForm(ashaClip.noteId));
  const replyRows = await admin.from("notes").select("reply_to_note_id, show_date").eq("group_id", groupId).eq("reply_to_note_id", ashaClip.noteId);
  check("a voice reply is stored against the clip and goes in the next show", reply.status === 200 && replyRows.data?.length === 1 && replyRows.data[0].show_date === n3.body.showDate);
  check("a reply to something that is not a clip here is refused", (await ben(`/api/groups/${groupId}/notes`, replyForm(crypto.randomUUID()))).status === 400 && (await ben(`/api/groups/${groupId}/notes`, replyForm("nonsense"))).status === 400);


  // Errors carry a code the screen can translate.
  check("errors carry a code", (await outsider(`/api/groups/${groupId}`)).body.code === "group_not_found" && (await (await fetch(`${base}/api/me`)).json()).code === "signed_out");

  // One file for sharing: only for someone who may play the show.
  const file = await ben(`/api/groups/${groupId}/show/mp3`, { method: "POST" });
  const mp3 = file.body.url ? await fetch(file.body.url) : null;
  check("the show downloads as one MP3", file.status === 200 && mp3?.status === 200 && mp3.headers.get("content-type") === "audio/mpeg" && Number(mp3.headers.get("content-length")) > 20000);
  const fileAgain = await ben(`/api/groups/${groupId}/show/mp3`, { method: "POST" });
  const rendered = await admin.from("episode_variants").select("language, mp3_path").not("mp3_path", "is", null);
  check("the file is made once and reused", fileAgain.status === 200 && rendered.data.filter((r) => r.mp3_path.includes("-en-IN-")).length >= 1);
  check("an outsider cannot download it", (await outsider(`/api/groups/${groupId}/show/mp3`, { method: "POST" })).status === 404);

  // Slack: owner only, Slack addresses only, never shown back.
  check("a member cannot connect Slack", (await patchGroup(ben, { slackWebhookUrl: "https://hooks.slack.com/services/T0/B0/abc" })).status === 403);
  check("an address that is not Slack's is refused", (await patchGroup(asha, { slackWebhookUrl: "https://evil.example/hook" })).body.code === "bad_webhook");
  const connected = await patchGroup(asha, { slackWebhookUrl: "https://hooks.slack.com/services/T0000/B0000/notARealHook" });
  const ashaGroup = (await asha(`/api/groups/${groupId}`)).body;
  check("the owner connects Slack and only 'connected' is shown", connected.status === 200 && ashaGroup.slackConnected === true && !JSON.stringify(ashaGroup).includes("hooks.slack.com"));
  check("members cannot read the address from the database", ((await createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).from("group_secrets").select("*")).data ?? []).length === 0);

  // Slack channel for the bot: owner only, channel IDs only, one group per
  // channel, and kept only if the bot can really post there. The IDs are
  // made up, so Slack itself refuses them.
  check("a member cannot connect a channel", (await patchGroup(ben, { slackChannelId: "C0000000000" })).status === 403);
  check("something that is not a channel ID is refused", (await patchGroup(asha, { slackChannelId: "#general" })).body.code === "bad_channel");
  const noBot = await patchGroup(asha, { slackChannelId: "C0000000000" });
  const kept = (await admin.from("group_secrets").select("slack_channel_id").eq("group_id", groupId).single()).data;
  check("a channel the bot cannot post in is refused and not kept", noBot.status === 400 && noBot.body.code === "bad_channel" && kept.slack_channel_id === null, JSON.stringify(noBot.body));
  const takenId = `C0E2E${run.toUpperCase()}`;
  const other = await admin.from("groups").insert({ name: `E2E other ${run}`, type: "team" }).select("id").single();
  otherGroupId = other.data.id;
  await admin.from("group_secrets").insert({ group_id: otherGroupId, slack_channel_id: takenId });
  const taken = await patchGroup(asha, { slackChannelId: takenId });
  check("a channel that belongs to another group cannot be taken", taken.status === 409 && taken.body.code === "channel_taken", JSON.stringify(taken.body));
  await admin.from("groups").delete().eq("id", otherGroupId);
  otherGroupId = null;
  check("webhook survives the channel attempts", (await asha(`/api/groups/${groupId}`)).body.slackConnected === true);
  // The Disconnect button clears both in one request.
  await admin.from("group_secrets").update({ slack_channel_id: takenId }).eq("group_id", groupId);
  const cleared = await patchGroup(asha, { slackWebhookUrl: "", slackChannelId: "" });
  const afterClear = (await admin.from("group_secrets").select("slack_webhook_url, slack_channel_id").eq("group_id", groupId).single()).data;
  check("disconnect clears the webhook and the channel together", cleared.status === 200 && afterClear.slack_webhook_url === null && afterClear.slack_channel_id === null, JSON.stringify(afterClear));
  await patchGroup(asha, { slackWebhookUrl: "https://hooks.slack.com/services/T0000/B0000/notARealHook" });

  const rebuilt = await asha(`/api/groups/${groupId}/build`, json({ date: firstShow }));
  check("owner can remake the first show", rebuilt.body.status === "ready" && rebuilt.body.reused === false);

  // The schedule: move the late note to a show whose cut-off has passed,
  // call the cron endpoint the way pg_cron does, and wait for the show.
  const past = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  await admin.from("notes").update({ show_date: past }).eq("group_id", groupId).eq("show_date", n3.body.showDate);
  const cron = (secret) => fetch(`${base}/api/cron/build-due`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  check("cron endpoint refuses a wrong secret", (await cron("wrong")).status === 401);
  const kicked = await (await cron(process.env.CRON_SECRET)).json();
  check("cron finds the due show", kicked.due >= 1, JSON.stringify(kicked));
  let status = "";
  for (let i = 0; i < 30 && status !== "ready"; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    status = (await admin.from("episodes").select("status").eq("group_id", groupId).eq("show_date", past).maybeSingle()).data?.status ?? "";
  }
  check("the scheduled show gets built", status === "ready", status);
  const again = await (await cron(process.env.CRON_SECRET)).json();
  check("a second run finds nothing to do for it", !JSON.stringify(again).includes("error") && again.due === kicked.due - 1, JSON.stringify(again));

  // Earlier shows. The scheduled show is now the latest; the first show is
  // an earlier one. Dan joined between the two and has never sent a note.
  const showAt = (who, day) => who(`/api/groups/${groupId}/show?date=${day}`);
  const mp3At = (who, day) => who(`/api/groups/${groupId}/show/mp3?date=${day}`, { method: "POST" });
  const danList = (await dan(`/api/groups/${groupId}/shows`)).body;
  check("the list has the latest show and the one before it", danList.latest === past && JSON.stringify(danList.earlier) === JSON.stringify([firstShow]), JSON.stringify(danList));
  check("home counts the earlier shows", (await dan(`/api/groups/${groupId}`)).body.earlierShows === 1);
  check("the latest show is locked for someone who gave nothing", (await dan(`/api/groups/${groupId}/show`)).body.show?.locked === true);
  const byDate = (await showAt(dan, past)).body.show;
  check("asking for the latest show by its date does not get round the lock", byDate?.locked === true && byDate.segments === undefined);
  check("and neither does the MP3", (await mp3At(dan, past)).status === 409 && (await dan(`/api/groups/${groupId}/show/mp3`, { method: "POST" })).status === 409);
  const old = (await showAt(dan, firstShow)).body.show;
  check("an earlier show is open to a member who gave nothing", old?.locked === false && old.latest === false && old.date === firstShow && old.segments.some((s) => s.type === "clip"));
  const oldMedia = old ? await fetch(old.segments[0].url) : null;
  check("its audio plays", oldMedia?.status === 200);
  const oldFile = await mp3At(dan, firstShow);
  const oldMp3 = oldFile.body.url ? await fetch(oldFile.body.url) : null;
  check("an earlier show downloads as one MP3", oldFile.status === 200 && oldMp3?.status === 200 && oldMp3.headers.get("content-type") === "audio/mpeg");
  const ownerOld = (await showAt(asha, firstShow)).body.show;
  const ownerNew = (await asha(`/api/groups/${groupId}/show`)).body.show;
  check("only the latest show can be remade", ownerOld?.rebuildsLeft === 0 && ownerNew?.date === past && ownerNew.latest === true && ownerNew.rebuildsLeft > 0, `${ownerOld?.rebuildsLeft} ${ownerNew?.rebuildsLeft}`);

  // Remaking an older show must not turn it into the latest one.
  const remadeOld = await asha(`/api/groups/${groupId}/build`, json({ date: firstShow }));
  const afterRemake = (await dan(`/api/groups/${groupId}/shows`)).body;
  check("remaking an earlier show leaves the latest one where it was", remadeOld.body.status === "ready" && afterRemake.latest === past && afterRemake.earlier[0] === firstShow && (await dan(`/api/groups/${groupId}/show`)).body.show?.locked === true, JSON.stringify(afterRemake));

  // Fay joins now: she gets the latest show, and nothing from before it.
  const fay = await member("f");
  await fay("/api/profile", json({ name: "Fay", speakLang: "en-IN", listenLang: "en-IN" }));
  await fay("/api/groups/join", json({ code }));
  const fayList = (await fay(`/api/groups/${groupId}/shows`)).body;
  check("a newcomer is offered the latest show and no earlier ones", fayList.latest === past && fayList.earlier.length === 0 && (await fay(`/api/groups/${groupId}`)).body.earlierShows === 0, JSON.stringify(fayList));
  check("a newcomer finds the latest show locked until they send a note", (await fay(`/api/groups/${groupId}/show`)).body.show?.locked === true);
  const hidden = await showAt(fay, firstShow);
  check("a show from before she joined is not there for her", hidden.status === 404 && hidden.body.code === "show_not_found" && (await mp3At(fay, firstShow)).status === 404);
  check("a day with no show answers the same way", (await showAt(asha, "2020-01-01")).status === 404 && (await showAt(asha, "2020-01-01")).body.code === "show_not_found");
  check("something that is not a date is refused", (await showAt(asha, "yesterday")).status === 400 && (await mp3At(asha, "2026-13-45")).status === 400);
  check("an outsider gets nothing by date or from the list", (await showAt(outsider, firstShow)).status === 404 && (await outsider(`/api/groups/${groupId}/shows`)).status === 404 && (await mp3At(outsider, firstShow)).status === 404);

  // Team group: the next show gets a written summary. The Slack address is
  // fake, so the post fails, which must not stop the show.
  await patchGroup(asha, { type: "team" });
  // Tie the group to a made-up channel behind the API's back, in Hindi,
  // which no member listens in: the show must still be built in it, and a
  // post Slack refuses must not stop the show or be recorded as sent.
  await admin.from("group_secrets").update({ slack_channel_id: `C0E2E${run.toUpperCase()}` }).eq("group_id", groupId);
  check("the owner picks the channel's language", (await patchGroup(asha, { slackLang: "hi-IN" })).status === 200 && (await asha(`/api/groups/${groupId}`)).body.slackChannel === true);
  const teamNote = await asha(`/api/groups/${groupId}/notes`, note());
  const teamCat = (await admin.from("notes").select("category").eq("group_id", groupId).order("created_at", { ascending: false }).limit(1)).data[0].category;
  check("a team note is sorted into a stand-up category", teamNote.status === 200 && ["done", "doing", "blocked", "decision"].includes(teamCat), teamCat);
  const teamBuilt = await asha(`/api/groups/${groupId}/build`, json({}));
  const teamShow = (await asha(`/api/groups/${groupId}/show`)).body.show;
  check("a team show carries a written summary", teamBuilt.body.status === "ready" && typeof teamShow.summary === "string" && teamShow.summary.includes("update for"), JSON.stringify(teamBuilt.body));
  const teamLangs = ((await admin.from("episode_variants").select("language").eq("episode_id", teamBuilt.body.episodeId)).data ?? []).map((v) => v.language);
  check("the show is also built in the channel's language", teamLangs.includes("hi-IN") && teamLangs.length === 3, teamLangs.join(","));
  const posted = (await admin.from("episodes").select("summary_posted_at").eq("id", teamBuilt.body.episodeId).single()).data;
  check("a failed Slack post is not recorded as posted", posted.summary_posted_at === null);
} catch (err) {
  failed++;
  console.log("FAIL threw:", err?.message);
} finally {
  if (groupId) {
    const notes = await admin.from("notes").select("audio_path, clip_path").eq("group_id", groupId);
    const paths = (notes.data ?? []).flatMap((n) => [n.audio_path, n.clip_path]).filter(Boolean);
    if (paths.length) await admin.storage.from("audio").remove(paths);
    await admin.from("groups").delete().eq("id", groupId);
  }
  if (otherGroupId) await admin.from("groups").delete().eq("id", otherGroupId);
  for (const id of users) await admin.auth.admin.deleteUser(id);
  console.log(failed ? `${failed} FAILED` : "all passed", "· cleaned up");
  process.exit(failed ? 1 : 0);
}
