"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/components/i18n";
import { SetupForm } from "@/components/setup-form";
import { Button } from "@/components/ui/button";
import { Field, Notice, bigButton, inputClass, linkButton, panel } from "@/components/ui/field";
import { api, postJson, type Me } from "@/lib/client/api";
import type { Group } from "@/lib/client/group";
import { LANGUAGES } from "@/lib/languages";

const TYPES = ["family", "friends", "team"] as const;

/** Invite link, members, group settings, and my own name and languages. */
export function SettingsScreen() {
  const { id } = useParams<{ id: string }>();
  const { t, problem } = useLang();
  const [group, setGroup] = useState<Group | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [webhook, setWebhook] = useState("");
  const [channel, setChannel] = useState("");

  const load = useCallback(async () => {
    try {
      const [g, m] = await Promise.all([api<Group>(`/api/groups/${id}`), api<Me>("/api/me")]);
      setGroup(g);
      setMe(m);
    } catch (err) {
      setError(problem(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the group changes
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once the browser session is available
    void load();
  }, [load]);

  if (!group || !me) return error ? <Notice>{error}</Notice> : <p>{t("app.loading")}</p>;

  const link = `${window.location.origin}/join/${group.inviteCode}`;
  const langName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code;
  const isOwner = group.role === "owner";

  async function patch(path: string, body: unknown) {
    setError(null);
    try {
      await postJson(path, body, "PATCH");
      await load();
      return true;
    } catch (err) {
      setError(problem(err));
      return false;
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError(t("set.copy_failed"));
    }
  }

  const check = "flex min-h-12 items-center gap-3";

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl">{group.name}</h1>

      <section className="flex flex-col gap-3">
        <p>{t("set.invite")}</p>
        <p className={`${panel} break-all p-3 text-base`}>{link}</p>
        <Button className={bigButton} onClick={copy}>
          {copied ? t("set.copied") : t("set.copy")}
        </Button>
      </section>

      {error ? <Notice>{error}</Notice> : null}

      <section>
        <p className="mb-2">{t("set.members")}</p>
        <ul className={panel}>
          {group.members.map((m) => (
            <li key={m.id} className="flex justify-between border-b-2 border-border px-4 py-3 last:border-b-0">
              <span>
                {m.name}
                {m.role === "owner" ? ` (${t("set.owner")})` : ""}
              </span>
              <span>{langName(m.listenLang)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2">{t("set.schedule", { time: group.cutoffTime })}</p>
      </section>

      {isOwner ? (
        <section className="flex flex-col gap-4">
          <Field label={t("set.kind")}>
            <select
              value={group.type}
              onChange={(e) => patch(`/api/groups/${id}`, { type: e.target.value })}
              className={inputClass}
            >
              {TYPES.map((value) => (
                <option key={value} value={value}>
                  {t(`type.${value}`)}
                </option>
              ))}
            </select>
          </Field>
          <label className={check}>
            <input
              type="checkbox"
              className="size-6"
              checked={group.giveToGet}
              onChange={(e) => patch(`/api/groups/${id}`, { giveToGet: e.target.checked })}
            />
            <span>{t("set.give")}</span>
          </label>
        </section>
      ) : null}

      {isOwner && group.type === "team" ? (
        <section className="flex flex-col gap-3">
          <p className="text-xl font-heading">{t("set.slack")}</p>
          {group.slackConnected ? (
            <>
              <p>{t(group.slackChannel ? "set.slack_channel_on" : "set.slack_on")}</p>
              {group.slackChannel ? (
                <Field label={t("set.slack_lang")}>
                  <select
                    value={group.slackLang}
                    onChange={(e) => patch(`/api/groups/${id}`, { slackLang: e.target.value })}
                    className={inputClass}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Button
                variant="neutral"
                className="h-12 w-full text-lg"
                onClick={() => patch(`/api/groups/${id}`, { slackWebhookUrl: "", slackChannelId: "" })}
              >
                {t("set.slack_remove")}
              </Button>
            </>
          ) : (
            <>
              <p>{t("set.slack_help")}</p>
              <input
                value={webhook}
                onChange={(e) => setWebhook(e.target.value)}
                placeholder="https://hooks.slack.com/services/…"
                autoComplete="off"
                className={inputClass}
              />
              <Button
                variant="neutral"
                className="h-12 w-full text-lg"
                disabled={!webhook}
                onClick={async () => {
                  if (await patch(`/api/groups/${id}`, { slackWebhookUrl: webhook.trim() })) setWebhook("");
                }}
              >
                {t("set.slack_connect")}
              </Button>
            </>
          )}
          {/* Offered until a channel is connected, also to a group that
              already has a webhook, so it can move to audio. */}
          {group.slackChannel ? null : (
            <>
              <p>{t("set.slack_channel_help")}</p>
              <input
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="C0123456789"
                autoComplete="off"
                className={inputClass}
              />
              <Button
                variant="neutral"
                className="h-12 w-full text-lg"
                disabled={!channel}
                onClick={async () => {
                  if (await patch(`/api/groups/${id}`, { slackChannelId: channel.trim() })) setChannel("");
                }}
              >
                {t("set.slack_channel_connect")}
              </Button>
            </>
          )}
        </section>
      ) : null}

      <section>
        <label className={check}>
          <input
            type="checkbox"
            className="size-6"
            checked={!group.missedMentionPaused}
            onChange={(e) => patch(`/api/groups/${id}/me`, { missedMentionPaused: !e.target.checked })}
          />
          <span>{t("set.missed")}</span>
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <p className="text-xl font-heading">{t("set.you")}</p>
        <SetupForm
          initial={me.profile}
          submitKey="app.save"
          onSaved={async () => {
            setSaved(true);
            await load();
          }}
        />
        {saved ? <p>{t("set.saved")}</p> : null}
      </section>

      <Link href={`/g/${id}`} className={linkButton}>
        {t("app.back_group")}
      </Link>
    </div>
  );
}
