import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./crypto";

describe("encryptSecret", () => {
  it("round-trips and never contains the plain text", () => {
    const stored = encryptSecret("sk-test-1234567890", "secret-a");
    expect(stored).not.toContain("sk-test");
    expect(decryptSecret(stored, "secret-a")).toBe("sk-test-1234567890");
  });

  it("gives a different value each time", () => {
    expect(encryptSecret("same", "s")).not.toBe(encryptSecret("same", "s"));
  });

  it("can't be read with another secret or after tampering", () => {
    const stored = encryptSecret("sk-test", "secret-a");
    expect(decryptSecret(stored, "secret-b")).toBeNull();
    const parts = stored.split(".");
    parts[3] = Buffer.from("other").toString("base64url");
    expect(decryptSecret(parts.join("."), "secret-a")).toBeNull();
    expect(decryptSecret("garbage", "secret-a")).toBeNull();
  });
});
