"use client";

import type { ReactNode } from "react";
import { useLang } from "@/components/i18n";
import { SetupForm } from "@/components/setup-form";
import type { Group } from "@/lib/client/group";
import { GUEST_NAME } from "@/lib/demo";

/**
 * Stands in front of a recorder in a demo copy. A visitor who came in with
 * one tap is still "Guest", speaking whatever language their browser is in.
 * The host says the name and the note is transcribed in the speaking
 * language, so both are asked for before the first note.
 */
export function GuestGate({
  group,
  onNamed,
  children,
}: {
  group: Group;
  onNamed: () => void | Promise<void>;
  children: ReactNode;
}) {
  const { t } = useLang();
  const mine = group.members.find((m) => m.id === group.me);
  if (!group.demo || !mine || mine.name !== GUEST_NAME) return <>{children}</>;
  return (
    <div className="flex flex-col gap-4">
      <p>{t("demo.who")}</p>
      <SetupForm
        initial={{ name: "", speakLang: mine.listenLang, listenLang: mine.listenLang }}
        submitKey="app.continue"
        onSaved={onNamed}
      />
    </div>
  );
}
