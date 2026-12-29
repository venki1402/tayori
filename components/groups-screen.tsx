"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { STORAGE_KEY, useLang } from "@/components/i18n";
import { Button } from "@/components/ui/button";
import { Notice, bigButton, linkButton, panel } from "@/components/ui/field";
import { api, postJson, type Me } from "@/lib/client/api";
import { ensureSession, hasSession } from "@/lib/client/supabase";
import { DEMO_KINDS } from "@/lib/demo";
import { LANGUAGES } from "@/lib/languages";

/** The language to start a first-time visitor in: one they chose before, or their browser's. */
function firstLanguage(): string {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) return saved;
  for (const tag of navigator.languages ?? []) {
    // Browsers call Odia "or"; Sarvam and Tayori call it "od".
    const short = tag.toLowerCase().split("-")[0]!.replace(/^or$/, "od");
    const match = LANGUAGES.find((l) => l.code.startsWith(`${short}-`));
    if (match) return match.code;
  }
  return "en-IN";
}

/** Your groups. A first-time visitor sees what Tayori is and how to start. */
export function GroupsScreen() {
  const router = useRouter();
  const { t, setLang, problem } = useLang();
  const [me, setMe] = useState<Me | null>(null);
  // The demos that have been seeded. None means the section is not shown.
  const [demos, setDemos] = useState<string[]>([]);
  const [opening, setOpening] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ kinds: string[] }>("/api/demo").then(
      (d) => setDemos(DEMO_KINDS.filter((k) => d.kinds.includes(k))),
      () => setDemos([]),
    );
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
    // The router keeps this screen alive while a demo is open. Leaving it
    // clears "Opening the demo…", so the buttons are back on return.
    return () => setOpening(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once; the translators change identity when the language is set
  }, []);

  /** One tap: an anonymous account, a private copy of the demo group, its latest show. */
  async function openDemo(kind: string) {
    setOpening(true);
    setError(null);
    try {
      await ensureSession();
      const lang = me?.profile?.listenLang ?? firstLanguage();
      const copy = await postJson<{ id: string }>("/api/demo", { kind, lang });
      if (!me?.profile) setLang(lang);
      router.push(`/g/${copy.id}/play`);
    } catch (err) {
      setError(problem(err));
      setOpening(false);
    }
  }

  if (!loaded) return <p>{t("app.loading")}</p>;
  const groups = me?.groups ?? [];
  const fresh = groups.length === 0;
  // For a first-time visitor the demo is the one big button on the page.
  const [first, ...rest] = demos;

  const demoSection = first ? (
    <section className="flex flex-col gap-3">
      <h2 className="text-2xl">{t("home.demo_title")}</h2>
      <p>{t("home.demo_intro")}</p>
      {opening ? (
        <p>{t("home.demo_opening")}</p>
      ) : (
        <>
          <Button
            variant={fresh ? "default" : "neutral"}
            className={fresh ? bigButton : "h-12 w-full text-lg"}
            onClick={() => openDemo(first)}
          >
            {t(`home.demo_${first}` as "home.demo_family")}
          </Button>
          {rest.map((kind) => (
            <Button key={kind} variant="neutral" className="h-12 w-full text-lg" onClick={() => openDemo(kind)}>
              {t(`home.demo_${kind}` as "home.demo_family")}
            </Button>
          ))}
        </>
      )}
    </section>
  ) : null;

  return (
    <div className="flex flex-col gap-6">
      {fresh ? (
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
      {fresh ? demoSection : null}
      {error ? <Notice>{error}</Notice> : null}
      <Link
        href="/new"
        className={`${linkButton} ${fresh && !first ? "h-16 bg-main font-heading shadow-shadow" : ""}`}
      >
        {t("home.create")}
      </Link>
      {fresh ? <p>{t("home.have_invite")}</p> : demoSection}
    </div>
  );
}
