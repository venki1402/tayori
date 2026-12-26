"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLang } from "@/components/i18n";
import { Notice, linkButton, panel } from "@/components/ui/field";
import { api, type Me } from "@/lib/client/api";
import { hasSession } from "@/lib/client/supabase";

/** Your groups. A first-time visitor sees what Tayori is and how to start. */
export function GroupsScreen() {
  const { t, setLang, problem } = useLang();
  const [me, setMe] = useState<Me | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // No account is created just for looking at this page.
        if (await hasSession()) {
          const mine = await api<Me>("/api/me");
          setMe(mine);
          if (mine.profile) setLang(mine.profile.listenLang);
        }
      } catch (err) {
        setError(problem(err));
      } finally {
        setLoaded(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once; the translators change identity when the language is set
  }, []);

  if (!loaded) return <p>{t("app.loading")}</p>;
  const groups = me?.groups ?? [];

  return (
    <div className="flex flex-col gap-6">
      {groups.length === 0 ? (
        <p>{t("home.intro")}</p>
      ) : (
        <ul className={panel}>
          {groups.map((g) => (
            <li key={g.id} className="border-b-2 border-border last:border-b-0">
              <Link href={`/g/${g.id}`} className="flex min-h-14 items-center px-4 text-xl font-heading">
                {g.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {error ? <Notice>{error}</Notice> : null}
      <Link
        href="/new"
        className={`${linkButton} ${groups.length === 0 ? "h-16 bg-main font-heading shadow-shadow" : ""}`}
      >
        {t("home.create")}
      </Link>
      {groups.length === 0 ? <p>{t("home.have_invite")}</p> : null}
    </div>
  );
}
