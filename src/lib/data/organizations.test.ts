import { describe, expect, it } from "vitest";
import { cleanOrgName, ORG_NAME_MAX } from "./organizations";

describe("cleanOrgName", () => {
  it("trims and collapses spaces", () => {
    expect(cleanOrgName("  Acme   Health  ")).toBe("Acme Health");
  });

  it("rejects empty, too long or non-text names", () => {
    expect(cleanOrgName("   ")).toBeNull();
    expect(cleanOrgName("x".repeat(ORG_NAME_MAX + 1))).toBeNull();
    expect(cleanOrgName(null)).toBeNull();
  });
});
