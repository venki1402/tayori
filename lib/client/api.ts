"use client";

const KEY = "tayori-passcode";

export function readPasscode(): string {
  return localStorage.getItem(KEY) ?? "";
}

export function savePasscode(value: string): void {
  localStorage.setItem(KEY, value);
}

/** fetch with the demo passcode attached. Throws the server's message. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { ...init.headers, "x-demo-passcode": readPasscode() },
  });
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  return body;
}
