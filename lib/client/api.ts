"use client";

import { supabase } from "./supabase";

/** fetch with the member's session token attached. Throws the server's message. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = (await supabase().auth.getSession()).data.session?.access_token;
  const res = await fetch(path, {
    ...init,
    headers: { ...init.headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}

export const postJson = <T,>(path: string, body: unknown) =>
  api<T>(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

export type Profile = { name: string; speakLang: string; listenLang: string };
export type Me = {
  profile: Profile | null;
  groups: { id: string; name: string; type: string; role: string }[];
};
