"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "./errors";

let client: SupabaseClient | null = null;

/** The browser's Supabase client. It keeps the session in localStorage. */
export function supabase(): SupabaseClient {
  client ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
  return client;
}

export async function hasSession(): Promise<boolean> {
  return (await supabase().auth.getSession()).data.session !== null;
}

/**
 * Makes sure this browser has an account. A new visitor gets an anonymous
 * one: no email, no password, it lives in this browser.
 */
export async function ensureSession(): Promise<void> {
  if (await hasSession()) return;
  const { error } = await supabase().auth.signInAnonymously();
  if (!error) return;
  // Say which kind of failure it is: only one of these is fixed by waiting.
  const code =
    error.status === 429
      ? "too_many_joins"
      : error.code === "anonymous_provider_disabled"
        ? "joining_off"
        : "session_start";
  throw new ApiError(error.message, code, error.status ?? 0);
}
