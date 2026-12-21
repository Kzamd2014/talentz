import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, CODE_LENGTH, formatCode, hashCode, linkHash, looksLikeCode, newCode, normalizeCode } from "./code";
import { hashToken, newToken } from "./token";

describe("access codes", () => {
  it("are 10 characters from 32 that are hard to mix up: 50 bits", () => {
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(CODE_LENGTH * Math.log2(CODE_ALPHABET.length)).toBeGreaterThanOrEqual(50);
    for (const c of "01IO") expect(CODE_ALPHABET).not.toContain(c);
    const codes = new Set(Array.from({ length: 2000 }, newCode));
    expect(codes.size).toBe(2000);
    for (const c of codes) expect(c).toMatch(/^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
  });

  it("accept lower case, spaces and dashes when typed, and nothing else", () => {
    const code = newCode();
    const raw = code.replace("-", "");
    expect(normalizeCode(code)).toBe(raw);
    expect(normalizeCode(` ${raw.toLowerCase().slice(0, 3)} ${raw.slice(3).toLowerCase()} `)).toBe(raw);
    expect(formatCode(raw)).toBe(code);
    for (const bad of ["", "ABCDE", "ABCDE-FGHJK2", "ABCDE-FGHI0", "ABCDE_FGHJK", "x".repeat(50)]) expect(looksLikeCode(bad)).toBe(false);
  });

  it("are stored as a hash that no link token can match", () => {
    const code = newCode();
    const hash = hashCode(code)!;
    expect(hash).toBe(hashCode(code.toLowerCase()));
    expect(hash).not.toContain(code.replace("-", ""));
    expect(hash).not.toBe(hashToken(code));
    expect(linkHash(code)).toBe(hash);
    const token = newToken();
    expect(linkHash(token)).toBe(hashToken(token));
    expect(linkHash("not a link")).toBeNull();
  });
});
