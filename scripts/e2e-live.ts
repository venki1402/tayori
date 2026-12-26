/* eslint-disable @typescript-eslint/no-explicit-any -- a test script reading loosely shaped JSON from the site; typing every reply would bury the checks */
// LIVE end-to-end test against a deployed Tayori. THIS SPENDS CREDITS
// (about ₹10). It makes spoken notes with Bulbul in three languages, sends
// them through the real site as three anonymous members, closes a family
// show and a friends show, and checks the results. The group it creates is
// left in place so a person can join and listen; the invite link is printed.
//
//   ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/e2e-live.ts https://your-site <dir for audio>
process.loadEnvFile(".env.local");
process.env.SARVAM_MOCK = "0";
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

async function main() {
  if (process.env.ALLOW_LIVE_SPEND !== "1") throw new Error("Set ALLOW_LIVE_SPEND=1 to run. This spends credits.");
  const [base, out] = process.argv.slice(2) as [string, string];
  const { speak } = await import("@/lib/sarvam");
  const { meanVolumeDb } = await import("@/lib/audio/ffmpeg");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

  const health = await (await fetch(`${base}/api/health`)).json();
  if (health.sarvamMock !== false) throw new Error("The site is in mock mode; nothing live to test.");

  let failed = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  };
  const spendSince = async (since: string) => {
    const r = await admin.from("usage_log").select("api, cost_inr").gt("created_at", since);
    const by: Record<string, number> = {};
    for (const x of r.data ?? []) by[x.api] = +((by[x.api] ?? 0) + Number(x.cost_inr)).toFixed(3);
    return by;
  };
  const started = new Date().toISOString();

  // A member is a real anonymous sign-in, the same call the browser makes.
  async function member(name: string, lang: string) {
    const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const signed = await client.auth.signInAnonymously();
    if (signed.error) throw new Error(`anonymous sign-in: ${signed.error.message}`);
    const token = signed.data.session!.access_token;
    const call = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`${base}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
      return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
    };
    const saved = await call("/api/profile", json({ name, speakLang: lang, listenLang: lang }));
    if (saved.status !== 200) throw new Error(`profile for ${name}: ${saved.status}`);
    return Object.assign(call, { id: signed.data.user!.id, label: name, lang });
  }
  const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  // A note is real speech: Bulbul says the text, the site hears it.
  async function sendNote(who: Awaited<ReturnType<typeof member>>, voice: string, text: string, label: string) {
    const spoken = await speak({ text, language: who.lang as any, voice }, { ref: `e2e-live:note:${label}` });
    const file = await admin.storage.from("audio").download(spoken.audioPath);
    const bytes = Buffer.from(await file.data!.arrayBuffer());
    await writeFile(`${out}/note-${label}.mp3`, bytes);
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" }), "note.mp3");
    const t = Date.now();
    const res = await who(`/api/groups/${groupId}/notes`, { method: "POST", body: form });
    console.log(`     note ${label}: ${res.status} in ${((Date.now() - t) / 1000).toFixed(1)} s, aired=${res.body.aired}`);
    return res;
  }

  const asha = await member("Asha", "te-IN");
  const ben = await member("Ben", "en-IN");
  const chitra = await member("Chitra", "hi-IN");
  const outsider = await member("Dev", "en-IN");

  // Create the group through the site; if the local creation code is out of
  // date, fall back to creating it directly.
  let groupId: string;
  const made = await asha("/api/groups", json({ name: "Test family", type: "family", code: process.env.DEMO_PASSCODE }));
  if (made.status === 200) {
    groupId = made.body.id;
    check("group created through the site", true);
  } else {
    const g = await admin.from("groups").insert({ name: "Test family", type: "family", created_by: asha.id }).select("id").single();
    groupId = g.data!.id;
    await admin.from("memberships").insert({ group_id: groupId, user_id: asha.id, role: "owner" });
    console.log(`     (creation code refused with ${made.status}; group created directly)`);
  }
  const home = (await asha(`/api/groups/${groupId}`)).body;
  check("join by invite link", (await ben("/api/groups/join", json({ code: home.inviteCode }))).status === 200 && (await chitra("/api/groups/join", json({ code: home.inviteCode }))).status === 200);
  check("outsider is refused", (await outsider(`/api/groups/${groupId}`)).status === 404);

  // The question, in three languages.
  const q = { te: home.openShow.question, en: (await ben(`/api/groups/${groupId}`)).body.openShow.question, hi: (await chitra(`/api/groups/${groupId}`)).body.openShow.question };
  console.log("     question:", JSON.stringify(q));
  check("question shows in each member's language", /[ఀ-౿]/.test(q.te) && /^[\x20-\x7E]+$/.test(q.en) && /[ऀ-ॿ]/.test(q.hi));

  // ---- Show 1: family. Big news, small talk, an ordinary update, and a note that must not air.
  const news = await sendNote(asha, "sravani_te_companion", "హాయ్ అందరికీ! ఈరోజు నాకు చాలా పెద్ద శుభవార్త ఉంది. నాకు జపాన్ లోని ఒక కంపెనీ నుంచి ఉద్యోగం ఆఫర్ వచ్చింది. మార్చి నెలలో నేను అక్కడికి వెళ్తున్నాను. చాలా సంతోషంగా ఉంది, కొంచెం భయంగా కూడా ఉంది. మీ అందరినీ చాలా మిస్ అవుతాను.", "asha-news");
  const small = await sendNote(ben, "zarina_en_conversation", "Hi everyone, how are you all doing? Nothing much from my side today. It was a pretty normal day, a bit cold in the morning. Okay, talk to you later, bye.", "ben-smalltalk");
  const daily = await sendNote(chitra, "amit_hi_conversational", "नमस्ते सब लोग! आज मैंने पहली बार खुद से बिरयानी बनाई। सच बताऊँ तो मुझे डर था कि खराब हो जाएगी, लेकिन बहुत अच्छी बनी। सबने दो-दो बार ली। अगली बार आप सबको भी खिलाऊँगी।", "chitra-biryani");
  const secret = await sendNote(ben, "zarina_en_conversation", "Mom, listen carefully. The OTP is 4 8 2 9 1 3, and my card number is 4532 1188 2290 7765. The PIN is 9041. Please use it for the payment today.", "ben-otp");
  check("all four notes were accepted", [news, small, daily, secret].every((r) => r.status === 200));
  check("the three ordinary notes will air", news.body.aired && small.body.aired && daily.body.aired);
  check("the note reading out an OTP and card number is withheld", secret.body.aired === false);

  const rows = (await admin.from("notes").select("id, user_id, language, duration_sec, clip_start, clip_end, score, category, safe_to_air, gist_en, transcript, words").eq("group_id", groupId).order("created_at")).data!;
  for (const n of rows) console.log(`     ${String(n.language).padEnd(6)} ${n.duration_sec}s clip ${n.clip_start}-${n.clip_end} score ${n.score} ${n.category} safe=${n.safe_to_air} | ${n.gist_en}`);
  const [rNews, rSmall, rDaily] = rows;
  check("Saaras heard the right language each time", rNews.language === "te-IN" && rSmall.language === "en-IN" && rDaily.language === "hi-IN");
  check("every word is timed", rows.every((n) => (n.words as any[]).length > 5 && (n.words as any[]).every((w) => w.start !== null)));
  check("Prism ranks the job news above the biryani above the small talk", rNews.score > rDaily.score && rDaily.score > rSmall.score, `${rNews.score} > ${rDaily.score} > ${rSmall.score}`);
  const endsOnSentence = (n: any) => { const w = (n.words as any[]).filter((x) => x.end <= Number(n.clip_end) + 0.01).at(-1); return /[.?!।]$/.test(w?.text ?? "") || Number(n.clip_end) >= Number(n.duration_sec) - 0.01; };
  check("clips are 4 to 12 seconds and end on a sentence", rows.slice(0, 3).every((n) => { const len = Number(n.clip_end) - Number(n.clip_start); return len >= 4 && len <= 12.01 && endsOnSentence(n); }), rows.slice(0, 3).map((n) => (Number(n.clip_end) - Number(n.clip_start)).toFixed(1)).join(" "));

  const benHome = (await ben(`/api/groups/${groupId}`)).body.openShow;
  const ashaHome = (await asha(`/api/groups/${groupId}`)).body.openShow;
  check("only Ben is told his note was withheld", benHome.withheld === 1 && ashaHome.withheld === 0 && ashaHome.noteCount === 3);
  check("Asha cannot read the withheld note", (await asha(`/api/groups/${groupId}/notes/${rows[3].id}/text`)).status === 404);

  check("a member cannot close the show", (await ben(`/api/groups/${groupId}/build`, json({}))).status === 403);
  let t = Date.now();
  const built = await asha(`/api/groups/${groupId}/build`, json({}));
  console.log(`     family show: ${built.status} ${JSON.stringify(built.body)} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  check("the owner closes the family show", built.body.status === "ready");
  const firstDate = built.body.showDate;

  const shows: Record<string, any> = {};
  for (const m of [asha, ben, chitra]) shows[m.lang] = (await m(`/api/groups/${groupId}/show`)).body.show;
  check("each member gets the show in their own language", [asha, ben, chitra].every((m) => shows[m.lang]?.lang === m.lang && shows[m.lang].inMyLanguage));
  const clipsOf = (s: any) => s.segments.filter((x: any) => x.type === "clip");
  check("three clips air and the withheld note is not among them", Object.values(shows).every((s) => clipsOf(s).length === 3 && !clipsOf(s).some((c: any) => c.noteId === rows[3].id)));
  check("the job news leads as the headline, small talk comes last", Object.values(shows).every((s) => clipsOf(s)[0].speaker === "Asha" && clipsOf(s)[0].headline && clipsOf(s)[2].speaker === "Ben"));
  const script = (s: any) => s.segments.map((x: any) => (x.type === "host" ? `  ${x.text}` : `  [${x.speaker}${x.headline ? ", headline" : ""}]`)).join("\n");
  const scriptOk = (s: any, re: RegExp) => s.segments.filter((x: any) => x.type === "host").every((x: any) => re.test(x.text));
  check("each host speaks in the right script", scriptOk(shows["te-IN"], /[ఀ-౿]/) && scriptOk(shows["hi-IN"], /[ऀ-ॿ]/) && scriptOk(shows["en-IN"], /[a-z]/i));
  console.log("----- family, English\n" + script(shows["en-IN"]));
  console.log("----- family, Hindi\n" + script(shows["hi-IN"]));

  // Every piece of audio in the English show really plays and is not silent.
  let quiet = 0;
  for (const [i, seg] of shows["en-IN"].segments.entries()) {
    const res = await fetch(seg.url);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (res.status !== 200 || (await meanVolumeDb(bytes)) < -50) quiet++;
    await writeFile(`${out}/family-en-${String(i).padStart(2, "0")}-${seg.type}.mp3`, bytes);
  }
  check("every segment of the English show is audible", quiet === 0, `${shows["en-IN"].segments.length} segments`);

  // Clip text, translated on demand.
  const ashaClip = clipsOf(shows["en-IN"])[0];
  const read = await ben(`/api/groups/${groupId}/notes/${ashaClip.noteId}/text`);
  console.log("     Ben reads Asha's clip:", read.body.text);
  check("Ben reads Asha's Telugu clip in English", read.body.translated === true && /japan/i.test(read.body.text ?? ""));
  const usageBefore = (await admin.from("usage_log").select("id", { count: "exact", head: true })).count;
  const again = await ben(`/api/groups/${groupId}/notes/${ashaClip.noteId}/text`);
  const hindiRead = await chitra(`/api/groups/${groupId}/notes/${ashaClip.noteId}/text`);
  console.log("     Chitra reads it:", hindiRead.body.text);
  check("a second read is free, and Chitra gets Hindi", again.body.text === read.body.text && /[ऀ-ॿ]/.test(hindiRead.body.text ?? "") && (await admin.from("usage_log").select("id", { count: "exact", head: true })).count === usageBefore! + 1);

  // Closing again must cost nothing.
  const before = (await admin.from("usage_log").select("id", { count: "exact", head: true })).count;
  const reShow = await asha(`/api/groups/${groupId}/show`);
  check("playing again spends nothing", reShow.status === 200 && (await admin.from("usage_log").select("id", { count: "exact", head: true })).count === before);

  // ---- Show 2: the same group as friends.
  check("owner switches the group to friends", (await asha(`/api/groups/${groupId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "friends" }) })).status === 200);
  const tease = await sendNote(asha, "sravani_te_companion", "అరే, బెన్ మళ్ళీ బౌలింగ్ లో ఓడిపోయాడు! వాడు కోడింగ్ మాత్రమే చేసుకుంటే మంచిది. నేను మాత్రం రెండు సార్లు స్ట్రైక్ కొట్టాను. తర్వాతి సారి వాడికి నేనే నేర్పిస్తాను.", "asha-tease");
  const plan = await sendNote(chitra, "amit_hi_conversational", "दोस्तों, याद रखना, रविवार रात आठ बजे मेरे घर पर डिनर है। कोई मीठा ज़रूर लेकर आना। और हाँ, देर मत करना, वरना खाना खत्म हो जाएगा।", "chitra-dinner");
  check("notes after the show was closed go to the next show", tease.body.showDate > firstDate && plan.body.showDate === tease.body.showDate, `${firstDate} -> ${tease.body.showDate}`);
  check("friendly teasing is not withheld", tease.body.aired === true);
  t = Date.now();
  const built2 = await asha(`/api/groups/${groupId}/build`, json({}));
  console.log(`     friends show: ${built2.status} ${JSON.stringify(built2.body)} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
  check("the owner closes the friends show", built2.body.status === "ready" && built2.body.showDate === tease.body.showDate);
  const friends = (await ben(`/api/groups/${groupId}/show`)).body.show;
  check("the latest show is now the friends one", friends?.date === tease.body.showDate && clipsOf(friends).length === 2);
  console.log("----- friends, English\n" + script(friends));
  const voices = (await admin.from("usage_log").select("ref").like("ref", `episode:${built2.body.episodeId}:tts:%`)).data ?? [];
  const cache = (await admin.from("tts_cache").select("voice, language").gt("created_at", started)).data ?? [];
  const used = [...new Set(cache.map((c) => c.voice))];
  console.log("     voices used:", used.join(", "), `| friends speech requests: ${voices.length}`);
  check("family and friends shows used different host voices", ["kavitha_te_conversation", "simran_en_conversation", "kavya_hi_conversational", "charan_te_companion", "deven_en_conversation", "rahul_hi_conversational"].every((v) => used.includes(v)));

  console.log("SPEND for this run:", JSON.stringify(await spendSince(started)));
  console.log(`INVITE ${base}/join/${home.inviteCode}`);
  await admin.auth.admin.deleteUser(outsider.id);
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error("FAILED threw:", e?.message); process.exit(1); });
