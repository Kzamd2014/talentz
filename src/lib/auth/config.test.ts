/**
 * The auth API's self-service endpoints that would let a signed-in person
 * change who they appear to be stay switched off.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("auth config", () => {
  it("switches off anonymous sign-in, changing your own name or email, linking accounts by hand, and starting a sign-in without the sign-in page", () => {
    const source = readFileSync("src/lib/auth/config.ts", "utf8");
    const paths = source.match(/disabledPaths:\s*\[([^\]]*)\]/)?.[1] ?? "";
    for (const path of ["/sign-in/anonymous", "/sign-in/magic-link", "/sign-in/social", "/update-user", "/change-email", "/link-social"]) expect(paths).toContain(`"${path}"`);
  });
});
