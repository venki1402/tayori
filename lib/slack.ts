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
      body: JSON.stringify({ text }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
