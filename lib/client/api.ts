"use client";

import { ApiError } from "./errors";
import { supabase } from "./supabase";

export { ApiError };

/** fetch with the member's session token attached. Throws ApiError on failure. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = (await supabase().auth.getSession()).data.session?.access_token;
  const res = await fetch(path, {
    ...init,
    headers: { ...init.headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) {
    throw new ApiError(body.error ?? `Request failed (${res.status})`, body.code ?? "unknown", res.status);
  }
  return body;
}

export const postJson = <T,>(path: string, body: unknown, method = "POST") =>
  api<T>(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

export type Profile = { name: string; speakLang: string; listenLang: string };
export type Me = {
  profile: Profile | null;
  groups: { id: string; name: string; type: string; role: string }[];
};
