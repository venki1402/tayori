import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pickLanguages } from "@/lib/pipeline/episode";
import { escapeSlack, isSlackChannelId, postMessage, uploadToChannel } from "@/lib/slack";

// No test here reaches Slack: fetch is always replaced.
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Call = [string, RequestInit];
const upload = {
  channelId: "C0123456789",
  filename: "tayori-2026-12-28.mp3",
  title: "Platform: show for 2026-12-28",
  bytes: new Uint8Array([1, 2, 3, 4]),
  comment: "Done\n• Asha: shipped <!channel> & more",
};

beforeEach(() => {
  vi.stubEnv("SLACK_BOT_TOKEN", "xoxb-test-token");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Slack channel IDs and text", () => {
  it("accepts only channel IDs", () => {
    expect(isSlackChannelId("C0123456789")).toBe(true);
    expect(isSlackChannelId("G0123ABCDE")).toBe(true);
    for (const bad of ["#general", "general", "U0123456789", "c0123456789", "C012", "C0123456789 ", "", null, 5]) {
      expect(isSlackChannelId(bad), String(bad)).toBe(false);
    }
  });
  it("escapes what Slack would read as markup", () => {
    expect(escapeSlack("a < b & <!channel>")).toBe("a &lt; b &amp; &lt;!channel&gt;");
  });
});

describe("uploadToChannel", () => {
  it("asks for an address, sends the bytes, then shares the file with the summary", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ ok: true, upload_url: "https://files.slack.com/upload/v1/abc", file_id: "F1" }))
      .mockResolvedValueOnce(new Response("OK - 4", { status: 200 }))
      .mockResolvedValueOnce(reply({ ok: true, files: [{ id: "F1" }] }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await uploadToChannel(upload)).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [first, second, third] = fetchMock.mock.calls as unknown as Call[];

    expect(first![0]).toBe("https://slack.com/api/files.getUploadURLExternal");
    expect(first![1].body).toBe("filename=tayori-2026-12-28.mp3&length=4");
    expect((first![1].headers as Record<string, string>).authorization).toBe("Bearer xoxb-test-token");

    // The upload address gets the bytes and no token.
    expect(second![0]).toBe("https://files.slack.com/upload/v1/abc");
    expect(JSON.stringify(second![1].headers)).not.toContain("xoxb");
    expect((second![1].body as Blob).size).toBe(4);

    expect(third![0]).toBe("https://slack.com/api/files.completeUploadExternal");
    expect(JSON.parse(third![1].body as string)).toEqual({
      files: [{ id: "F1", title: "Platform: show for 2026-12-28" }],
      channel_id: "C0123456789",
      initial_comment: "Done\n• Asha: shipped &lt;!channel&gt; &amp; more",
    });
  });

  it("reports Slack's error and stops when the bot is not in the channel", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ ok: true, upload_url: "https://files.slack.com/upload/v1/abc", file_id: "F1" }))
      .mockResolvedValueOnce(new Response("OK", { status: 200 }))
      .mockResolvedValueOnce(reply({ ok: false, error: "not_in_channel" }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await uploadToChannel(upload)).toEqual({ ok: false, error: "not_in_channel" });
  });

  it("sends no audio when the scope is missing", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({ ok: false, error: "missing_scope" }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await uploadToChannel(upload)).toEqual({ ok: false, error: "missing_scope" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends no audio to an address that is not Slack's", async () => {
    for (const url of ["https://files.slack.com.evil.example/u", "http://files.slack.com/u", "https://evil.example/slack.com"]) {
      const fetchMock = vi.fn().mockResolvedValueOnce(reply({ ok: true, upload_url: url, file_id: "F1" }));
      vi.stubGlobal("fetch", fetchMock);
      expect(await uploadToChannel(upload), url).toEqual({ ok: false, error: "bad_upload_url" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("does not share a file whose bytes were refused", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(reply({ ok: true, upload_url: "https://files.slack.com/upload/v1/abc", file_id: "F1" }))
      .mockResolvedValueOnce(new Response("no", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await uploadToChannel(upload)).toEqual({ ok: false, error: "upload_http_500" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says the file may have been shared when Slack never answers the last call", async () => {
    for (const last of [() => Promise.reject(new Error("timeout")), () => Promise.resolve(reply({}, 503))]) {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(reply({ ok: true, upload_url: "https://files.slack.com/upload/v1/abc", file_id: "F1" }))
        .mockResolvedValueOnce(new Response("OK", { status: 200 }))
        .mockImplementationOnce(last);
      vi.stubGlobal("fetch", fetchMock);
      expect(await uploadToChannel(upload)).toMatchObject({ ok: false, maybeSent: true });
    }
  });

  it("calls nothing without a token, a real channel ID or any bytes", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await uploadToChannel({ ...upload, channelId: "#general" })).toEqual({ ok: false, error: "channel_not_found" });
    expect(await uploadToChannel({ ...upload, bytes: new Uint8Array() })).toEqual({ ok: false, error: "empty_file" });
    vi.stubEnv("SLACK_BOT_TOKEN", "");
    expect(await uploadToChannel(upload)).toEqual({ ok: false, error: "slack_not_configured" });
    expect(await postMessage("C0123456789", "hello")).toEqual({ ok: false, error: "slack_not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("postMessage", () => {
  it("posts escaped text as the bot", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(reply({ ok: true, ts: "1.2" }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await postMessage("C0123456789", "a < b")).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as Call;
    expect(url).toBe("https://slack.com/api/chat.postMessage");
    expect(JSON.parse(init.body as string)).toEqual({ channel: "C0123456789", text: "a &lt; b" });
  });
  it("treats a network failure as a refusal, not a crash", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")));
    expect(await postMessage("C0123456789", "hello")).toEqual({ ok: false, error: "unreachable" });
  });
});

describe("pickLanguages", () => {
  it("keeps the most common listening languages without Slack", () => {
    expect(pickLanguages(["te-IN", "hi-IN", "te-IN", "ta-IN", "kn-IN"], null)).toEqual(["te-IN", "hi-IN", "ta-IN"]);
  });
  it("always builds the channel's language, inside the same cap", () => {
    expect(pickLanguages(["te-IN", "hi-IN", "te-IN", "ta-IN"], "en-IN")).toEqual(["en-IN", "te-IN", "hi-IN"]);
    expect(pickLanguages(["te-IN", "en-IN"], "en-IN")).toEqual(["en-IN", "te-IN"]);
    expect(pickLanguages([], "en-IN")).toEqual(["en-IN"]);
  });
});
