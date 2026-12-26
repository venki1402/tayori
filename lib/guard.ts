import { timingSafeEqual } from "node:crypto";

/**
 * Temporary gate for the public endpoints until sign-in exists (phase 2).
 * Returns a 401 response when the passcode header is wrong, otherwise null.
 */
export function requirePasscode(request: Request): Response | null {
  const expected = process.env.DEMO_PASSCODE;
  if (!expected) {
    return Response.json({ error: "DEMO_PASSCODE is not set" }, { status: 500 });
  }
  const given = request.headers.get("x-demo-passcode") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return Response.json({ error: "Wrong passcode" }, { status: 401 });
  }
  return null;
}
