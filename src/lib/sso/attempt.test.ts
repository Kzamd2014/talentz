import { afterEach, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/lib/ai/crypto";
import { attemptCookie, packAttempt, readAttempt, returnUrl } from "./attempt";
import { companySignInMessage, problemCode, trialMessage } from "./messages";

afterEach(() => vi.unstubAllEnvs());
const waiting = { state: "s", nonce: "n", verifier: "v", orgId: "o", version: "w" };

describe("the cookie a browser carries while away", () => {
  it("can be read back for ten minutes, and shows nothing", () => {
    const packed = packAttempt({ ...waiting, trialBy: "user-1" }, 0);
    expect(packed).not.toContain("user-1");
    expect(readAttempt(packed, 9 * 60_000)).toEqual({ ...waiting, trialBy: "user-1" });
    expect(readAttempt(packed, 10 * 60_000)).toBeNull();
  });

  it("isn't believed when changed, made for something else, or missing a part", () => {
    const packed = packAttempt(waiting);
    expect(readAttempt(`${packed.slice(0, -4)}AAAA`)).toBeNull();
    const later = Date.now() + 60_000;
    for (const value of [{ ...waiting, until: later }, { ...waiting, purpose: "company-sign-in" }, { ...waiting, purpose: "company-sign-in", until: later, state: "" }, "text", null]) {
      expect(readAttempt(encryptSecret(JSON.stringify(value)))).toBeNull();
    }
    for (const value of [undefined, "", "x", "x".repeat(5000)]) expect(readAttempt(value)).toBeNull();
  });

  it("is out of reach of scripts, and only sent over https on a real site", () => {
    vi.stubEnv("APP_URL", "https://talentz.test");
    expect(attemptCookie("x")).toMatchObject({ name: "__Secure-talentz.company", httpOnly: true, secure: true, sameSite: "lax", path: "/sign-in/company" });
    expect(attemptCookie("").maxAge).toBe(0);
    expect(returnUrl("org-1")).toBe("https://talentz.test/sign-in/company/return/org-1");
  });
});

describe("messages after a company sign-in", () => {
  it("are our own words, and only for our own codes", () => {
    expect(companySignInMessage(problemCode("no-account"))).toMatch(/Ask an owner/);
    for (const code of [undefined, "", "access_denied", "company_<b>", "company_toString", "company___proto__"]) expect(companySignInMessage(code)).toBeUndefined();
    expect(trialMessage("ok")).toMatchObject({ ok: true });
    expect(trialMessage(problemCode("no-account"))).toMatchObject({ ok: false });
    expect(trialMessage("else")).toBeUndefined();
  });
});
