import { describe, expect, it, vi } from "vitest";
import { clientIp, turnstileSiteKey, verifyTurnstile } from "./turnstile";

const keys = { TURNSTILE_SITE_KEY: "site-key", TURNSTILE_SECRET_KEY: "secret-key" };
const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe("bot check on the email sign-in form", () => {
  it("is off unless both keys are set, so self-hosted installs need no Cloudflare account", async () => {
    expect(turnstileSiteKey({})).toBeUndefined();
    expect(turnstileSiteKey({ TURNSTILE_SITE_KEY: "site-key" })).toBeUndefined();
    expect(turnstileSiteKey(keys)).toBe("site-key");
    const fetchImpl = answer({ success: false });
    expect(await verifyTurnstile(null, undefined, {}, fetchImpl)).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("asks Cloudflare with the secret, the token and the visitor's address", async () => {
    const fetchImpl = answer({ success: true, action: "sign-in" });
    expect(await verifyTurnstile("token-1", "203.0.113.9", keys, fetchImpl)).toBe(true);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const sent = init.body as URLSearchParams;
    expect(Object.fromEntries(sent)).toEqual({ secret: "secret-key", response: "token-1", remoteip: "203.0.113.9" });
  });

  it("refuses a missing, failed or other-page token", async () => {
    expect(await verifyTurnstile("", undefined, keys, answer({ success: true }))).toBe(false);
    expect(await verifyTurnstile("t", undefined, keys, answer({ success: false }))).toBe(false);
    expect(await verifyTurnstile("t", undefined, keys, answer({ success: true, action: "other" }))).toBe(false);
    expect(await verifyTurnstile("t", undefined, keys, answer({ success: true }, false))).toBe(false);
    expect(await verifyTurnstile("x".repeat(3000), undefined, keys, answer({ success: true }))).toBe(false);
  });

  it("sends no email when Cloudflare can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchImpl = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await verifyTurnstile("t", undefined, keys, fetchImpl)).toBe(false);
  });

  it("reads the visitor's address from the proxy headers", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBeUndefined();
  });
});
