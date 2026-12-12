import { describe, expect, it } from "vitest";
import { hashToken, looksLikeToken, newToken } from "./token";

describe("private link tokens", () => {
  it("are long, random and URL-safe", () => {
    const a = newToken();
    const b = newToken();
    expect(a).not.toBe(b);
    expect(looksLikeToken(a)).toBe(true);
  });

  it("are stored as a hash that doesn't contain the token", () => {
    const token = newToken();
    const hash = hashToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashToken(token)).toBe(hash);
  });

  it("rejects anything that isn't a token", () => {
    expect(looksLikeToken("short")).toBe(false);
    expect(looksLikeToken("../../etc/passwd".padEnd(43, "a"))).toBe(false);
  });
});
