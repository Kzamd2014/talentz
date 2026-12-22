import { describe, expect, it } from "vitest";
import { namesFromEmails, redact } from "./redact";

describe("redact", () => {
  it("removes contact details and mentions", () => {
    expect(redact("Email me at sam.lee@acme.com or call +1 (555) 123-4567, see https://x.io/a and ask @priya"))
      .toBe("Email me at [email] or call [phone], see [link] and ask [name]");
  });

  it("removes capitalized words that don't start a sentence", () => {
    expect(redact("My manager Sarah never listens. Tom's team is great, unlike Ann's")).toBe(
      "My manager [name] never listens. Tom's team is great, unlike [name]'s",
    );
  });

  it("removes both words of a full name", () => {
    expect(redact("Ask about Jordan Lee today")).toBe("Ask about [name] [name] today");
    expect(redact("about Mary Jane Watson today")).toBe("about [name] [name] [name] today");
  });

  it("keeps sentence starts, common words and acronyms", () => {
    expect(redact("On Monday I asked HR and IT. They said OK")).toBe("On Monday I asked HR and IT. They said OK");
  });

  it("removes known names from invite emails in any case", () => {
    const names = namesFromEmails(["tom.baker@acme.com", "al@acme.com", "x_y-zed@acme.com"]);
    expect(names).toEqual(["tom", "baker", "zed"]);
    expect(redact("Tom is fine. talk to baker about it", names)).toBe("[name] is fine. talk to [name] about it");
  });
});
