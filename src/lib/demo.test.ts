import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemo } from "./demo";

describe("isDemo", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts common ways of typing on", () => {
    for (const value of ["on", "ON", " on ", '"on"', "true", "1", "yes"]) {
      vi.stubEnv("DEMO_MODE", value);
      expect(isDemo(), value).toBe(true);
    }
  });

  it("is off when unset or anything else", () => {
    for (const value of ["", "off", "false", "0", "no"]) {
      vi.stubEnv("DEMO_MODE", value);
      expect(isDemo(), value).toBe(false);
    }
  });
});
