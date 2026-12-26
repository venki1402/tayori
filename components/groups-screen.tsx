"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Notice, linkButton, panel } from "@/components/ui/field";
import { api, type Me } from "@/lib/client/api";
import { hasSession } from "@/lib/client/supabase";

/** Your groups. A first-time visitor sees what Tayori is and how to start. */
export function GroupsScreen() {
  const [me, setMe] = useState<Me | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // No account is created just for looking at this page.
        if (await hasSession()) setMe(await api<Me>("/api/me"));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load your groups.");
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  if (!loaded) return <p>Loading…</p>;
  const groups = me?.groups ?? [];

  return (
    <div className="flex flex-col gap-6">
      {groups.length === 0 ? (
        <p>
          Everyone in your group sends a short voice note in their own language. Each morning
          Tayori turns them into a little radio show, in the language you listen in.
        </p>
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
      <Link href="/new" className={`${linkButton} ${groups.length === 0 ? "h-16 bg-main font-heading shadow-shadow" : ""}`}>
        Create a group
      </Link>
      {groups.length === 0 ? <p>Have an invite link? Open it to join that group.</p> : null}
    </div>
  );
}
