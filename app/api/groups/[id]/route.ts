import { errorResponse } from "@/lib/api-errors";
import { MAX_BUILDS_PER_SHOW } from "@/lib/limits";
import { addDays } from "@/lib/pipeline/dates";
import { currentOpenShow } from "@/lib/server/group";
import { membership, requireUser } from "@/lib/server/auth";
import { isGroupType } from "@/lib/pipeline/persona";
import { questionFor } from "@/lib/server/question";
import { isLang } from "@/lib/languages";
import { isSlackChannelId, isSlackWebhook, postMessage } from "@/lib/slack";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Group home: members, who has sent a note for the next show, show status. */
export async function GET(request: Request, ctx: RouteContext<"/api/groups/[id]">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    const mine = await membership(session, id);
    if (!mine) return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });

    // Everything below is read as the member, so row-level security decides.
    const group = await session.db
      .from("groups")
      .select("id, name, type, cutoff_time, time_zone, invite_code, give_to_get, slack_lang")
      .eq("id", id)
      .single();
    if (group.error) throw new Error(`group read failed: ${group.error.message}`);
    const g = group.data as {
      id: string; name: string; type: string; cutoff_time: string; time_zone: string; invite_code: string; give_to_get: boolean; slack_lang: string;
    };
    const openShow = await currentOpenShow(g);

    const [members, notes, latest, open, profile] = await Promise.all([
      session.db
        .from("memberships")
        .select("user_id, role, missed_mention_paused, profiles(display_name, listen_lang)")
        .eq("group_id", id)
        .order("joined_at"),
      // Row-level security already hides other members' withheld notes.
      session.db
        .from("notes")
        .select("user_id, safe_to_air")
        .eq("group_id", id)
        .eq("show_date", openShow)
        .eq("status", "transcribed"),
      session.db
        .from("episodes")
        .select("show_date, streak")
        .eq("group_id", id)
        .eq("status", "ready")
        // Most recently built, not highest date: the two differ when a
        // group's cut-off time has just been changed.
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      session.db
        .from("episodes")
        .select("status, build_count, fail_reason")
        .eq("group_id", id)
        .eq("show_date", openShow)
        .maybeSingle(),
      session.db.from("profiles").select("listen_lang").eq("id", session.userId).single(),
    ]);
    const airing = (notes.data ?? []).filter((n) => n.safe_to_air !== false);
    const withheld = (notes.data ?? []).length - airing.length;
    const posted = new Set(airing.map((n) => n.user_id as string));
    const question = await questionFor(g, openShow, (profile.data?.listen_lang as string) ?? "en-IN");

    // A streak is only alive if its last show was for the day just gone.
    const lastDate = latest.data?.show_date as string | undefined;
    const streak = lastDate && lastDate >= addDays(openShow, -1) ? Number(latest.data?.streak ?? 0) : 0;
    const myRow = (members.data ?? []).find((m) => m.user_id === session.userId);
    // Members learn only whether Slack is connected, never the address or
    // the channel.
    const secret = await supabaseAdmin()
      .from("group_secrets")
      .select("slack_webhook_url, slack_channel_id")
      .eq("group_id", id)
      .maybeSingle();

    return Response.json({
      id: g.id,
      giveToGet: g.give_to_get,
      slackConnected: !!secret.data?.slack_webhook_url || !!secret.data?.slack_channel_id,
      // True when the bot posts the show's audio to a channel.
      slackChannel: !!secret.data?.slack_channel_id,
      slackLang: g.slack_lang,
      streak,
      missedMentionPaused: myRow?.missed_mention_paused === true,
      name: g.name,
      type: g.type,
      role: mine.role,
      me: session.userId,
      inviteCode: g.invite_code,
      cutoffTime: g.cutoff_time.slice(0, 5),
      timeZone: g.time_zone,
      openShow: {
        date: openShow,
        noteCount: airing.length,
        question,
        // How many of my own notes were kept out of this show.
        withheld,
        status: (open.data?.status as string | undefined) ?? "open",
        // Set when the last attempt to make this show failed.
        failReason: open.data?.status === "failed" ? ((open.data.fail_reason as string | null) ?? "unknown") : null,
        buildsLeft: Math.max(0, MAX_BUILDS_PER_SHOW - Number(open.data?.build_count ?? 0)),
      },
      latestShowDate: (latest.data?.show_date as string | undefined) ?? null,
      members: (members.data ?? []).map((m) => {
        const p = m.profiles as unknown as { display_name: string; listen_lang: string } | null;
        return {
          id: m.user_id,
          name: p?.display_name ?? "",
          listenLang: p?.listen_lang ?? "",
          role: m.role,
          posted: posted.has(m.user_id as string),
        };
      }),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

/** The owner changes the kind of group (which changes the host) or give-to-get. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/groups/[id]">) {
  const session = await requireUser(request);
  if (session instanceof Response) return session;
  try {
    const { id } = await ctx.params;
    const mine = await membership(session, id);
    if (!mine) return Response.json({ error: "Group not found", code: "group_not_found" }, { status: 404 });
    if (mine.role !== "owner") {
      return Response.json({ error: "Only the group's owner can change this", code: "owner_only" }, { status: 403 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      type?: unknown;
      giveToGet?: unknown;
      slackWebhookUrl?: unknown;
      slackChannelId?: unknown;
      slackLang?: unknown;
    };
    const change: Record<string, unknown> = {};
    if (body.type !== undefined) {
      if (!isGroupType(body.type)) {
        return Response.json({ error: "Pick family, friends or team" }, { status: 400 });
      }
      change.type = body.type;
    }
    if (body.giveToGet !== undefined) {
      if (typeof body.giveToGet !== "boolean") {
        return Response.json({ error: "Give-to-get is on or off" }, { status: 400 });
      }
      change.give_to_get = body.giveToGet;
    }
    if (body.slackLang !== undefined) {
      if (!isLang(body.slackLang)) {
        return Response.json({ error: "Pick a language", code: "bad_languages" }, { status: 400 });
      }
      change.slack_lang = body.slackLang;
    }
    // A fresh query for every call: a builder is not reused.
    const secrets = () => supabaseAdmin().from("group_secrets");
    let touched = false;
    // The Slack address lives in a table members cannot read. An empty
    // string disconnects it.
    if (body.slackWebhookUrl !== undefined) {
      touched = true;
      const url = body.slackWebhookUrl === "" ? null : body.slackWebhookUrl;
      if (url !== null && !isSlackWebhook(url)) {
        return Response.json(
          { error: "That is not a Slack webhook address", code: "bad_webhook" },
          { status: 400 },
        );
      }
      const saved = await secrets().upsert({ group_id: id, slack_webhook_url: url });
      if (saved.error) throw new Error(`webhook save failed: ${saved.error.message}`);
    }
    // The channel the bot posts the show to. Saved first, because the
    // unique key is what stops a channel being taken by a second group;
    // then the bot says so in the channel, which also proves it can post
    // there. If it cannot, the channel is not kept.
    if (body.slackChannelId !== undefined) {
      touched = true;
      const channel = body.slackChannelId === "" ? null : body.slackChannelId;
      if (channel !== null && !isSlackChannelId(channel)) {
        return Response.json({ error: "That is not a Slack channel ID", code: "bad_channel" }, { status: 400 });
      }
      const saved = await secrets().upsert({ group_id: id, slack_channel_id: channel });
      if (saved.error?.code === "23505") {
        return Response.json(
          { error: "That channel is already connected to another group", code: "channel_taken" },
          { status: 409 },
        );
      }
      if (saved.error) throw new Error(`channel save failed: ${saved.error.message}`);
      if (channel !== null) {
        const group = await supabaseAdmin().from("groups").select("name").eq("id", id).single();
        const hello = await postMessage(
          channel,
          `This channel is now connected to the Tayori group "${group.data?.name ?? ""}". Each show will be posted here as audio with a written summary.`,
        );
        if (!hello.ok) {
          await secrets().update({ slack_channel_id: null }).eq("group_id", id);
          console.error(`slack connect failed: ${hello.error}`);
          return Response.json(
            { error: "Tayori could not post in that channel. Invite the Tayori bot to it, then try again.", code: "bad_channel" },
            { status: 400 },
          );
        }
      }
    }
    if (!touched && Object.keys(change).length === 0) {
      return Response.json({ error: "Nothing to change" }, { status: 400 });
    }
    if (Object.keys(change).length > 0) {
      const { error } = await supabaseAdmin().from("groups").update(change).eq("id", id);
      if (error) throw new Error(`group update failed: ${error.message}`);
    }
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
