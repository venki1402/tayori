import { CreditsExhaustedError, SarvamError } from "./errors";

const BASE_URL = "https://api.sarvam.ai";
const MAX_RETRIES = 2; // only for 429, so at most 3 requests per call
// A request that never answers once held a build until the function was
// killed, which left the show stuck. Nothing here takes this long.
const TIMEOUT_MS = 45_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The one place that talks to api.sarvam.ai. Adds the key, retries a rate
 * limit with backoff (capped), and never retries anything else.
 */
export async function sarvamFetch(
  path: string,
  init: () => RequestInit,
  backoffMs = 1000,
): Promise<unknown> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new SarvamError("SARVAM_API_KEY is not set");

  for (let attempt = 0; ; attempt++) {
    const base = init();
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        ...base,
        headers: { ...base.headers, "api-subscription-key": key },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Read inside the try: the time limit also covers the body.
      if (res.ok) return await res.json();
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        // Given a status so that callers treat it as Sarvam being down and
        // stop, instead of as a bad answer worth another paid attempt.
        throw new SarvamError(`Sarvam ${path} timed out`, 504);
      }
      throw err;
    }
    if (res.status === 402) throw new CreditsExhaustedError();
    if (res.status === 429 && attempt < MAX_RETRIES) {
      await sleep(backoffMs * 2 ** attempt);
      continue;
    }
    // The body can echo input, so only the error code is kept.
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string };
    } | null;
    throw new SarvamError(
      `Sarvam ${path} failed: ${res.status} ${body?.error?.code ?? ""}`.trim(),
      res.status,
    );
  }
}
