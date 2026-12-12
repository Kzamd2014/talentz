import { describe, expect, it } from "vitest";
import { signInEmail } from "./email";

describe("signInEmail", () => {
  const url = "http://localhost:3000/api/auth/magic-link/verify?token=abc&callbackURL=%2Fdashboard";

  it("includes the link and how long it lasts, in plain text and HTML", () => {
    const email = signInEmail("kim@example.com", url, 15);
    expect(email.to).toBe("kim@example.com");
    expect(email.text).toContain(url);
    expect(email.text).toContain("15 minutes");
    expect(email.html).toContain(url.replace(/&/g, "&amp;"));
  });

  it("escapes the link in HTML", () => {
    const email = signInEmail("kim@example.com", 'http://x/"><script>', 15);
    expect(email.html).not.toContain("<script>");
  });
});
