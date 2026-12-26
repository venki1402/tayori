"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useLang } from "@/components/i18n";
import { SetupFormWithSession } from "@/components/new-group-screen";
import { Button } from "@/components/ui/button";
import { Notice, bigButton } from "@/components/ui/field";
import { api, postJson, type Me } from "@/lib/client/api";
import { hasSession } from "@/lib/client/supabase";

type Invite = { name: string; invitedBy: string | null };

/** The invite link: see the group, continue, say who you are, and you are in. */
export function JoinScreen() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { t, problem } = useLang();
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"welcome" | "setup" | "joining">("welcome");

  useEffect(() => {
    api<Invite>(`/api/invites/${code}`).then(setInvite, (err: unknown) => setError(problem(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load the invite once per code
  }, [code]);

  async function join() {
    setStep("joining");
    try {
      const group = await postJson<{ id: string }>("/api/groups/join", { code });
      router.push(`/g/${group.id}`);
    } catch (err) {
      setError(problem(err));
      setStep("welcome");
    }
  }

  async function onContinue() {
    setError(null);
    // Someone who already has a profile in this browser goes straight in.
    const known = (await hasSession()) ? (await api<Me>("/api/me").catch(() => null))?.profile : null;
    if (known) await join();
    else setStep("setup");
  }

  if (error && !invite) return <Notice>{error}</Notice>;
  if (!invite) return <p>{t("app.loading")}</p>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p>{invite.invitedBy ? t("join.invited_by", { name: invite.invitedBy }) : t("join.invited")}</p>
        <p className="text-3xl font-heading">{invite.name}</p>
      </div>
      {step === "welcome" ? (
        <>
          <p>{t("join.pitch")}</p>
          <Button className={bigButton} onClick={onContinue}>
            {t("app.continue")}
          </Button>
        </>
      ) : null}
      {step === "setup" ? <SetupFormWithSession onSaved={join} /> : null}
      {step === "joining" ? <p>{t("join.joining")}</p> : null}
      {error ? <Notice>{error}</Notice> : null}
    </div>
  );
}
