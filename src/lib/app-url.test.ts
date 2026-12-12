import { describe, expect, it } from "vitest";
import { appUrl } from "./app-url";

describe("appUrl", () => {
  it("prefers APP_URL, then BETTER_AUTH_URL, then Vercel's production address", () => {
    expect(appUrl({ APP_URL: "https://t.example.org/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://t.example.org");
    expect(appUrl({ BETTER_AUTH_URL: "https://a.example.org" })).toBe("https://a.example.org");
    expect(appUrl({ VERCEL_PROJECT_PRODUCTION_URL: "talentz.vercel.app" })).toBe("https://talentz.vercel.app");
    expect(appUrl({})).toBe("http://localhost:3000");
  });
});
