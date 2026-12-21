import { describe, expect, it, vi } from "vitest";
import { checkWebhookUrl, maskWebhookUrl, payloadFor, postToChannel } from "./webhook";

const SLACK = "https://hooks.slack.com/services/T000/B000/XXXXXXXXXXXXXXXX";
const TEAMS = "https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?api-version=2016-06-01&sig=zzz";
const TEAMS_PP = "https://default1234.ab.environment.api.powerplatform.com:443/powerautomate/automations/direct/workflows/abc/triggers/manual/paths/invoke?sig=zzz";

describe("webhook addresses", () => {
  it("accept only each service's own webhook hosts over https", () => {
    expect(checkWebhookUrl("slack", SLACK)).toBe(SLACK);
    expect(checkWebhookUrl("teams", TEAMS)).toBeTruthy();
    expect(checkWebhookUrl("teams", TEAMS_PP)).toBeTruthy();
    expect(checkWebhookUrl("teams", "https://acme.webhook.office.com/webhookb2/x")).toBeTruthy();
    for (const bad of [
      SLACK.replace("https", "http"),
      "https://hooks.slack.com.evil.test/services/x",
      "https://evil.test/hooks.slack.com",
      "https://user:pw@hooks.slack.com/services/x",
      "https://hooks.slack.com:8443/services/x",
      "https://169.254.169.254/latest",
      "not a url",
    ]) {
      expect(checkWebhookUrl("slack", bad), bad).toBeNull();
    }
    expect(checkWebhookUrl("slack", TEAMS)).toBeNull();
    expect(checkWebhookUrl("teams", SLACK)).toBeNull();
    expect(checkWebhookUrl("teams", "https://logic.azure.com.evil.test/x")).toBeNull();
  });

  it("show only enough of a saved address to recognize it", () => {
    const masked = maskWebhookUrl(SLACK);
    expect(masked).toBe("hooks.slack.com/…XXXX");
    expect(masked).not.toContain("T000");
  });
});

describe("posting", () => {
  it("send plain text to Slack and an Adaptive Card to Teams", async () => {
    expect(payloadFor("slack", "Hi")).toEqual({ text: "Hi" });
    expect(JSON.stringify(payloadFor("teams", "Hi"))).toContain('"type":"AdaptiveCard"');
    const fetcher = vi.fn(async () => new Response("ok", { status: 200 }));
    expect(await postToChannel("slack", SLACK, "Hello team", fetcher as never)).toEqual({ ok: true });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(SLACK);
    expect(init.redirect).toBe("error");
    expect(JSON.parse(String(init.body))).toEqual({ text: "Hello team" });
  });

  it("report a failure instead of throwing, and never call another address", async () => {
    const failing = vi.fn(async () => new Response("no", { status: 404 }));
    expect(await postToChannel("slack", SLACK, "Hi", failing as never)).toEqual({ ok: false, error: "The channel answered 404." });
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await postToChannel("teams", TEAMS, "Hi", down as never)).toEqual({ ok: false, error: "The channel couldn't be reached." });
    const never = vi.fn();
    expect((await postToChannel("slack", "https://evil.test/x", "Hi", never as never)).ok).toBe(false);
    expect(never).not.toHaveBeenCalled();
  });

  it("refuse a message with a link before sending anything", async () => {
    const fetcher = vi.fn();
    await expect(postToChannel("slack", SLACK, "Answer at https://talentz.test/s/abc", fetcher as never)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
