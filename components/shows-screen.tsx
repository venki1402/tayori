"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useLang } from "@/components/i18n";
import { Notice, linkButton, panel } from "@/components/ui/field";
import { api } from "@/lib/client/api";

type Shows = { latest: string | null; earlier: string[] };

/** Earlier shows: the few before the latest one. Tap a day to hear it. */
export function ShowsScreen() {
  const { id } = useParams<{ id: string }>();
  const { t, date, problem } = useLang();
  const [shows, setShows] = useState<Shows | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setShows(await api<Shows>(`/api/groups/${id}/shows`));
      } catch (err) {
        setError(problem(err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the group changes
  }, [id]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl">{t("group.earlier")}</h1>
      {error ? <Notice>{error}</Notice> : null}
      {!shows ? (
        error ? null : <p>{t("app.loading")}</p>
      ) : shows.earlier.length === 0 ? (
        <p>{t("shows.none")}</p>
      ) : (
        <ul className={panel}>
          {shows.earlier.map((day) => (
            <li key={day} className="border-b-2 border-border last:border-b-0">
              <Link href={`/g/${id}/play?date=${day}`} className="flex min-h-14 items-center px-4 text-xl font-heading">
                {t("play.title", { date: date(day) })}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {shows?.latest ? (
        <Link href={`/g/${id}/play`} className={linkButton}>
          {t("play.latest")}
        </Link>
      ) : null}
      <Link href={`/g/${id}`} className={linkButton}>
        {t("app.back_record")}
      </Link>
    </div>
  );
}
