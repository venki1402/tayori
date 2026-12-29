"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { GuestGate } from "@/components/guest-gate";
import { useLang } from "@/components/i18n";
import { Recorder, type SendResult } from "@/components/recorder";
import { Notice, linkButton, panel } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { Group } from "@/lib/client/group";
import { hasKey } from "@/lib/i18n";

/** Group home: record a note for the next show, see who has sent one. */
export function GroupHome() {
  const { id } = useParams<{ id: string }>();
  const { t, date, problem } = useLang();
  const [group, setGroup] = useState<Group | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setGroup(await api<Group>(`/api/groups/${id}`));
      setError(null);
    } catch (err) {
      setError(problem(err));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the group changes
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once the browser session is available
    void load();
  }, [load]);

  async function send(blob: Blob): Promise<SendResult> {
    const form = new FormData();
    form.append("audio", blob);
    const reply = await api<{ transcript: string; aired: boolean }>(`/api/groups/${id}/notes`, {
      method: "POST",
      body: form,
    });
    void load();
    return { lines: [reply.aired ? t("rec.sent") : t("rec.sent_withheld"), reply.transcript] };
  }

  if (!group) return error ? <Notice>{error}</Notice> : <p>{t("app.loading")}</p>;

  const mine = group.members.find((m) => m.id === group.me);
  const open = group.openShow;
  const failKey = `err.${open.failReason}`;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-4xl">{group.name}</h1>
      {group.streak > 0 ? (
        <p className="text-xl font-heading">
          {group.streak === 1 ? t("group.streak_one") : t("group.streak_many", { n: group.streak })}
        </p>
      ) : null}
      <p>
        {mine?.posted ? `${t("group.note_in")} ` : ""}
        {t("group.next_show", { date: date(open.date), time: group.cutoffTime })} {t("group.any_time")}
      </p>

      {group.latestShowDate ? (
        <Link href={`/g/${id}/play`} className={`${linkButton} h-auto min-h-20 !bg-main px-4 py-2 text-center text-xl font-heading shadow-shadow`}>
          {t("group.listen", { date: date(group.latestShowDate) })}
        </Link>
      ) : null}

      {open.failReason ? (
        <Notice>
          {t("group.failed")} {hasKey(failKey) ? t(failKey) : t("err.unknown")}
        </Notice>
      ) : null}

      <div className={`${panel} p-4`}>
        <p className="text-base">{t("group.question")}</p>
        <p className="text-xl font-heading">{open.question}</p>
      </div>

      {group.demo ? <p>{t("demo.hint")}</p> : null}
      <GuestGate group={group} onNamed={load}>
        <Recorder send={send} quiet={!!group.latestShowDate} />
      </GuestGate>

      {open.withheld > 0 ? <Notice>{t("group.withheld")}</Notice> : null}

      {group.earlierShows > 0 ? (
        <Link href={`/g/${id}/shows`} className={linkButton}>
          {t("group.earlier")}
        </Link>
      ) : null}

      <div>
        <p className="mb-2">{t("group.for_next")}</p>
        <ul className={panel}>
          {group.members.map((m) => (
            <li key={m.id} className="flex justify-between border-b-2 border-border px-4 py-3 last:border-b-0">
              <span>{m.name}</span>
              <span>{m.posted ? t("group.sent") : t("group.not_yet")}</span>
            </li>
          ))}
        </ul>
      </div>

      {!group.latestShowDate || group.role === "owner" ? (
        <Link href={`/g/${id}/play`} className={linkButton}>
          {t("group.shows")}
        </Link>
      ) : null}
      <Link href={`/g/${id}/settings`} className={linkButton}>
        {t("group.settings")}
      </Link>
    </div>
  );
}
