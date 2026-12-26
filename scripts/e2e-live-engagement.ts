/* eslint-disable @typescript-eslint/no-explicit-any -- a test script reading loosely shaped JSON from the site */
// LIVE test of the phase 4 features on a deployed Tayori. THIS SPENDS
// CREDITS (about ₹6). Two consecutive shows in one group: a member who gives
// nothing is locked out and named by the host, a voice reply airs the next
// day, and the streak reaches a milestone. The group is deleted afterwards.
//
//   ALLOW_LIVE_SPEND=1 pnpm dlx tsx scripts/e2e-live-engagement.ts https://your-site
process.loadEnvFile(".env.local");
process.env.SARVAM_MOCK = "0";
import { createClient } from "@supabase/supabase-js";

async function main() {
  if (process.env.ALLOW_LIVE_SPEND !== "1") throw new Error("Set ALLOW_LIVE_SPEND=1 to run. This spends credits.");
  const base = process.argv[2]!;
  const { speak } = await import("@/lib/sarvam");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  if ((await (await fetch(`${base}/api/health`)).json()).sarvamMock !== false) throw new Error("The site is in mock mode.");

  let failed = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  };
  const started = new Date().toISOString();
  const json = (body: unknown, method = "POST"): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const users: string[] = [];
  let groupId = "";

  async function member(name: string, lang: string) {
    const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const signed = await client.auth.signInAnonymously();
    if (signed.error) throw new Error(`anonymous sign-in: ${signed.error.message}`);
    users.push(signed.data.user!.id);
    const token = signed.data.session!.access_token;
    const call = async (path: string, init: RequestInit = {}) => {
      const res = await fetch(`${base}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } });
      return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
    };
    await call("/api/profile", json({ name, speakLang: lang, listenLang: lang }));
    return Object.assign(call, { id: signed.data.user!.id, lang });
  }
  async function sendNote(who: any, voice: string, text: string, label: string, replyTo?: string) {
    const spoken = await speak({ text, language: who.lang, voice }, { ref: `e2e-live:note:${label}` });
    const file = await admin.storage.from("audio").download(spoken.audioPath);
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(await file.data!.arrayBuffer())], { type: "audio/mpeg" }), "note.mp3");
    if (replyTo) form.append("replyTo", replyTo);
    const t = Date.now();
    const res = await who(`/api/groups/${groupId}/notes`, { method: "POST", body: form });
    console.log(`     note ${label}: ${res.status} in ${((Date.now() - t) / 1000).toFixed(1)} s ${JSON.stringify(res.body.timings ?? res.body)}`);
    return res;
  }
  const hostLines = (show: any) => show.segments.filter((s: any) => s.type === "host").map((s: any) => s.text);
  const print = (title: string, show: any) =>
    console.log(`----- ${title}\n` + show.segments.map((s: any) => (s.type === "host" ? `  ${s.text}` : `  [${s.speaker}${s.headline ? ", headline" : ""}]`)).join("\n"));

  try {
    const asha = await member("Asha", "te-IN");
    const ben = await member("Ben", "en-IN");
    const cara = await member("Cara", "en-IN");
    const g = await admin.from("groups").insert({ name: "Streak test", type: "family", created_by: asha.id }).select("id, invite_code").single();
    groupId = g.data!.id;
    await admin.from("memberships").insert({ group_id: groupId, user_id: asha.id, role: "owner" });
    await ben("/api/groups/join", json({ code: g.data!.invite_code }));
    await cara("/api/groups/join", json({ code: g.data!.invite_code }));
    // The host only names people who have been members for a day.
    await admin.from("memberships").update({ joined_at: new Date(Date.now() - 3 * 86400000).toISOString() }).eq("group_id", groupId);

    // ---- Day 1: Asha and Ben give, Cara does not.
    await sendNote(asha, "sravani_te_companion", "హాయ్ అందరికీ! నాకు జపాన్ లోని ఒక కంపెనీ నుంచి ఉద్యోగం ఆఫర్ వచ్చింది. మార్చి నెలలో నేను అక్కడికి వెళ్తున్నాను. చాలా సంతోషంగా ఉంది.", "asha-news");
    await sendNote(ben, "zarina_en_conversation", "Hi all, I finally fixed the leaking tap in the kitchen today. It took me three hours and two trips to the hardware shop.", "ben-tap");
    let t = Date.now();
    const day1 = await asha(`/api/groups/${groupId}/build`, json({}));
    console.log(`     show 1 (2 notes, 2 languages) built in ${((Date.now() - t) / 1000).toFixed(1)} s: ${JSON.stringify(day1.body)}`);
    check("show 1 is built", day1.body.status === "ready");
    const ep1 = (await admin.from("episodes").select("id, streak, contributor_count, member_count").eq("id", day1.body.episodeId).single()).data!;
    check("2 of 3 members gave, so the streak starts at 1", ep1.streak === 1 && ep1.contributor_count === 2 && ep1.member_count === 3, JSON.stringify(ep1));
    check("the group home shows the streak", (await asha(`/api/groups/${groupId}`)).body.streak === 1);

    const caraLocked = (await cara(`/api/groups/${groupId}/show`)).body.show;
    check("Cara, who gave nothing, gets no audio", caraLocked?.locked === true && caraLocked.segments === undefined);
    const benShow1 = (await ben(`/api/groups/${groupId}/show`)).body.show;
    check("Ben, who gave, can play it", benShow1?.locked === false && benShow1.segments.length > 0);
    print("show 1, English", benShow1);
    check("the host says Cara was missed", hostLines(benShow1).at(-1).includes("Cara"), hostLines(benShow1).at(-1));

    // ---- Day 2: Ben answers Asha by voice, Cara gives, Asha does not.
    const ashaClip = benShow1.segments.find((s: any) => s.type === "clip" && s.speaker === "Asha");
    const reply = await sendNote(ben, "zarina_en_conversation", "Asha, congratulations on the Japan job! That is huge. Please bring back some matcha for all of us when you visit.", "ben-reply", ashaClip.noteId);
    check("the voice reply goes into the next show", reply.status === 200 && reply.body.showDate > day1.body.showDate);
    const unlock = await sendNote(cara, "zarina_en_conversation", "Hello everyone, sorry I was quiet yesterday. I baked banana bread this morning and it actually turned out well.", "cara-bread");
    check("sending a note unlocks show 1 for Cara straight away", unlock.status === 200 && (await cara(`/api/groups/${groupId}/show`)).body.show?.locked === false);
    // Pretend the streak was already 2, so today's show is a milestone.
    await admin.from("episodes").update({ streak: 2 }).eq("id", ep1.id);
    t = Date.now();
    const day2 = await asha(`/api/groups/${groupId}/build`, json({}));
    console.log(`     show 2 (2 notes, 2 languages) built in ${((Date.now() - t) / 1000).toFixed(1)} s: ${JSON.stringify(day2.body)}`);
    check("show 2 is built for the next day", day2.body.status === "ready" && day2.body.showDate > day1.body.showDate);
    const ep2 = (await admin.from("episodes").select("streak, contributor_count").eq("id", day2.body.episodeId).single()).data!;
    check("the streak carries on from yesterday's show", ep2.streak === 3 && ep2.contributor_count === 2, JSON.stringify(ep2));
    const show2 = (await ben(`/api/groups/${groupId}/show`)).body.show;
    print("show 2, English", show2);
    const lines2 = hostLines(show2);
    const benIndex = show2.segments.findIndex((s: any) => s.type === "clip" && s.speaker === "Ben");
    const introForReply = show2.segments[benIndex - 1]?.text ?? "";
    check("the reply airs in show 2 and is introduced as an answer to Asha", benIndex > 0 && /Asha/.test(introForReply), introForReply);
    check("the host celebrates three days in a row", /three|3/i.test(lines2.at(-1)), lines2.at(-1));
    check("the host says Asha was missed", lines2.at(-1).includes("Asha"));
    const asha2 = (await asha(`/api/groups/${groupId}/show`)).body.show;
    check("Asha gave nothing to show 2, so it is locked for her", asha2?.locked === true && asha2.date === day2.body.showDate);

    const spend = await admin.from("usage_log").select("api, cost_inr").gt("created_at", started);
    const by: Record<string, number> = {};
    for (const x of spend.data ?? []) by[x.api] = +((by[x.api] ?? 0) + Number(x.cost_inr)).toFixed(3);
    console.log("SPEND for this run:", JSON.stringify(by));
  } catch (err: any) {
    failed++;
    console.log("FAIL threw:", err?.message);
  } finally {
    if (groupId) {
      const notes = await admin.from("notes").select("audio_path, clip_path").eq("group_id", groupId);
      const paths = (notes.data ?? []).flatMap((n) => [n.audio_path, n.clip_path]).filter(Boolean) as string[];
      if (paths.length) await admin.storage.from("audio").remove(paths);
      await admin.from("groups").delete().eq("id", groupId);
    }
    for (const id of users) await admin.auth.admin.deleteUser(id);
    console.log(failed ? `${failed} FAILED` : "all passed", "· cleaned up");
    process.exit(failed ? 1 : 0);
  }
}
main();
