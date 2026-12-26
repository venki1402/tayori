"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
  const [invite, setInvite] = useState<Invite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"welcome" | "setup" | "joining">("welcome");

  useEffect(() => {
    api<Invite>(`/api/invites/${code}`).then(setInvite, (err: unknown) =>
      setError(err instanceof Error ? err.message : "This invite link is not valid."),
    );
  }, [code]);

  async function join() {
    setStep("joining");
    try {
      const group = await postJson<{ id: string }>("/api/groups/join", { code });
      router.push(`/g/${group.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join.");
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
  if (!invite) return <p>Loading…</p>;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p>{invite.invitedBy ? `${invite.invitedBy} invited you to` : "You are invited to"}</p>
        <p className="text-3xl font-heading">{invite.name}</p>
      </div>
      {step === "welcome" ? (
        <>
          <p>
            Send a short voice note in your own language. Each morning you get a little radio
            show of everyone&apos;s notes, in the language you listen in.
          </p>
          <Button className={bigButton} onClick={onContinue}>
            Continue
          </Button>
        </>
      ) : null}
      {step === "setup" ? <SetupFormWithSession onSaved={join} /> : null}
      {step === "joining" ? <p>Joining…</p> : null}
      {error ? <Notice>{error}</Notice> : null}
    </div>
  );
}
