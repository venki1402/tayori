// Only Slack's own incoming-webhook addresses are accepted. The server posts
// to whatever is stored here, so anything looser would let an owner make it
// call arbitrary addresses.
const SLACK_WEBHOOK = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9]+$/;

export const isSlackWebhook = (value: unknown): value is string =>
  typeof value === "string" && SLACK_WEBHOOK.test(value);

/**
 * Slack reads <...> as links and mentions, so a member named "<!channel>"
 * would ping everyone. These three replacements are Slack's own escaping.
 */
export const slackEscape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Posts plain text to a Slack channel. Returns whether Slack accepted it. */
export async function postToSlack(webhookUrl: string, text: string): Promise<boolean> {
  if (!isSlackWebhook(webhookUrl)) return false;
  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: slackEscape(text) }),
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
