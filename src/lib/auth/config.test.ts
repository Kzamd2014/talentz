/**
 * The auth API's self-service endpoints that would let a signed-in person
 * change who they appear to be stay switched off.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("auth config", () => {
  it("switches off anonymous sign-in, and changing your own name or email", () => {
    const source = readFileSync("src/lib/auth/config.ts", "utf8");
    const paths = source.match(/disabledPaths:\s*\[([^\]]*)\]/)?.[1] ?? "";
    for (const path of ["/sign-in/anonymous", "/update-user", "/change-email"]) expect(paths).toContain(`"${path}"`);
  });
});
