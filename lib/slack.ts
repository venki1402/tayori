// Everything that talks to Slack. Two ways out:
// - an incoming webhook the owner pasted (text only, any workspace);
// - the Tayori bot (SLACK_BOT_TOKEN), which can also upload the show's MP3
//   to a channel it has been invited to.

// Only Slack's own incoming-webhook addresses are accepted. The server posts
// to whatever is stored here, so anything looser would let an owner make it
// call arbitrary addresses.
const SLACK_WEBHOOK = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/;

export const isSlackWebhook = (value: unknown): value is string =>
  typeof value === "string" && SLACK_WEBHOOK.test(value);

/** Posts plain text to a Slack channel. Returns whether Slack accepted it. */
export async function postToSlack(webhookUrl: string, text: string): Promise<boolean> {
  if (!isSlackWebhook(webhookUrl)) return false;
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: escapeSlack(text) }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    // The status only: the address is a secret and the text is what members said.
    if (!res.ok) console.error(`slack post refused: ${res.status}`);
    return res.ok;
  } catch (err) {
    console.error(`slack post failed: ${err instanceof Error ? err.name : "unknown"}`);
    return false;
  }
}

// A public (C…) or private (G…) channel ID, as Slack shows it in a
// channel's details. The same rule is a check constraint in the database.
const SLACK_CHANNEL = /^[CG][A-Z0-9]{8,20}$/;

export const isSlackChannelId = (value: unknown): value is string =>
  typeof value === "string" && SLACK_CHANNEL.test(value);

/**
 * Slack reads &, < and > as markup, and "<!channel>" would notify everyone.
 * The summary is built from what members said, so it is escaped first.
 */
export const escapeSlack = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * ok, or Slack's own error code such as "not_in_channel". Never the token.
 * maybeSent: Slack did not answer, so the message may have gone out anyway.
 */
export type SlackResult = { ok: true } | { ok: false; error: string; maybeSent?: true };

const API = "https://slack.com/api/";
const TIMEOUT_MS = 8000;
const UPLOAD_TIMEOUT_MS = 30000;
/** Sharing a file waits for Slack to finish processing it. */
const COMPLETE_TIMEOUT_MS = 25000;

/** One Web API call as the bot. Slack answers 200 with ok:false on most errors. */
async function call(
  method: string,
  body: Record<string, unknown>,
  encoding: "json" | "form" = "json",
  timeoutMs = TIMEOUT_MS,
): Promise<Record<string, unknown> & { ok: boolean; error?: string }> {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) return { ok: false, error: "slack_not_configured" };
  try {
    const res = await fetch(API + method, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type":
          encoding === "json" ? "application/json; charset=utf-8" : "application/x-www-form-urlencoded",
      },
      body:
        encoding === "json"
          ? JSON.stringify(body)
          : new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)])).toString(),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, error: `http_${res.status}` };
    const json = (await res.json()) as Record<string, unknown>;
    return json.ok === true
      ? { ...json, ok: true }
      : { ok: false, error: typeof json.error === "string" ? json.error : "unknown_error" };
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

/** Posts text to a channel as the bot. The bot must be in the channel. */
export async function postMessage(channelId: string, text: string): Promise<SlackResult> {
  if (!isSlackChannelId(channelId)) return { ok: false, error: "channel_not_found" };
  const res = await call("chat.postMessage", { channel: channelId, text: escapeSlack(text) });
  return res.ok ? { ok: true } : { ok: false, error: res.error ?? "unknown_error" };
}

/** The upload address Slack hands back must be Slack's own before audio is sent to it. */
function isSlackUploadUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "slack.com" || url.hostname.endsWith(".slack.com"));
  } catch {
    return false;
  }
}

/**
 * Uploads one file to a channel with a comment, as a single message.
 * Slack's current flow (files.upload is deprecated): ask for an upload
 * address, send the bytes there, then complete the upload naming the
 * channel. Until the last call nothing is visible; a failure before it
 * leaves nothing behind.
 */
export async function uploadToChannel(input: {
  channelId: string;
  filename: string;
  title: string;
  bytes: Uint8Array;
  comment: string;
}): Promise<SlackResult> {
  if (!isSlackChannelId(input.channelId)) return { ok: false, error: "channel_not_found" };
  if (input.bytes.byteLength === 0) return { ok: false, error: "empty_file" };

  const ticket = await call(
    "files.getUploadURLExternal",
    { filename: input.filename, length: input.bytes.byteLength },
    "form",
  );
  if (!ticket.ok) return { ok: false, error: ticket.error ?? "unknown_error" };
  if (!isSlackUploadUrl(ticket.upload_url) || typeof ticket.file_id !== "string") {
    return { ok: false, error: "bad_upload_url" };
  }

  try {
    // No token here: the address itself is the permission.
    const sent = await fetch(ticket.upload_url, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: new Blob([new Uint8Array(input.bytes)]),
      redirect: "error",
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    });
    if (!sent.ok) return { ok: false, error: `upload_http_${sent.status}` };
  } catch {
    return { ok: false, error: "upload_unreachable" };
  }

  const done = await call(
    "files.completeUploadExternal",
    {
      files: [{ id: ticket.file_id, title: input.title }],
      channel_id: input.channelId,
      initial_comment: escapeSlack(input.comment),
    },
    "json",
    COMPLETE_TIMEOUT_MS,
  );
  if (done.ok) return { ok: true };
  const error = done.error ?? "unknown_error";
  // No answer, or a server error: Slack may still share the file. The
  // caller must not send the same thing another way.
  return error === "unreachable" || error.startsWith("http_5")
    ? { ok: false, error, maybeSent: true }
    : { ok: false, error };
}
