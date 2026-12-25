import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getGuide, listGuides, parseGuide, searchEntries } from "./guides";
import { guideForPath, PAGE_GUIDES } from "./page-guides";
import { searchGuides } from "./search";

const app = join(process.cwd(), "src/app");
/** The page a "*" or a real address leads to: "[id]" and the like stand for "*". */
function pageExists(address: string) {
  let dirs = [app];
  for (const part of address.split("/").filter(Boolean)) {
    dirs = dirs.flatMap((d) => {
      if (part !== "*") return [join(d, part)];
      return ["[id]", "[token]", "[planId]", "[tid]", "[pid]", "[cohortId]"].map((n) => join(d, n));
    }).filter((d) => existsSync(d));
  }
  return dirs.length > 0;
}

describe("the Help guides", () => {
  const guides = listGuides();

  it.each(guides.map((g) => [g.slug, g] as const))("%s has a clear title, a short summary and working links", (_, g) => {
    expect(g.summary.length).toBeLessThanOrEqual(130);
    expect(g.blocks.length).toBeGreaterThan(2);
    const headings = g.blocks.flatMap((b) => (b.type === "heading" ? [b.id] : []));
    expect(new Set(headings).size).toBe(headings.length);
    for (const slug of g.related) {
      expect(getGuide(slug), `related guide ${slug}`).not.toBeNull();
      expect(slug).not.toBe(g.slug);
    }
    if (g.open) expect(existsSync(join(app, g.open.href, "page.tsx")), g.open.href).toBe(true);
    const inline = g.blocks.flatMap((b) => (b.type === "list" ? b.items.flat() : b.type === "heading" ? [] : b.content));
    for (const link of inline.filter((i) => i.type === "link")) {
      if (/^https:\/\//.test(link.href)) continue;
      const [, slug, anchor] = /^([a-z0-9-]+)\.md(?:#(.+))?$/.exec(link.href) ?? [];
      const target = slug ? getGuide(slug) : null;
      expect(target, `link to ${link.href}`).not.toBeNull();
      if (anchor) expect(target!.blocks.some((b) => b.type === "heading" && b.id === anchor), link.href).toBe(true);
    }
  });

  it("has no em dashes", () => {
    for (const g of guides) expect(readFileSync(join(process.cwd(), `src/content/help/${g.slug}.md`), "utf8")).not.toContain("\u2014");
  });

  it("says what is wrong with a guide it can't read", () => {
    expect(() => parseGuide("x", "Hello")).toThrow(/x\.md/);
    expect(() => parseGuide("x", "---\ntitle: X\nsummary: Y\nsection: nope\norder: 1\n---\nHi")).toThrow(/unknown section/);
    expect(() => parseGuide("x", "---\ntitle: X\nsection: start\norder: 1\n---\nHi")).toThrow(/summary/);
  });
});

describe("Help with this page", () => {
  it("only names pages and guides that exist", () => {
    for (const [pattern, slug] of PAGE_GUIDES) {
      expect(getGuide(slug), slug).not.toBeNull();
      expect(pageExists(pattern), pattern).toBe(true);
    }
  });

  it("picks the closest guide", () => {
    expect(guideForPath("/dashboard")).toBe("getting-started");
    expect(guideForPath("/dashboard/assessments/123/people")).toBe("invite-people");
    expect(guideForPath("/dashboard/assessments/123")).toBe("getting-started");
    expect(guideForPath("/dashboard/changes/123/edit")).toBe("change-projects");
    expect(guideForPath("/dashboard/changes/123/adoption/456/edit")).toBe("track-adoption");
    expect(guideForPath("/s/some-token")).toBe("answer-a-survey");
    expect(guideForPath("/dashboard/something-new")).toBeNull();
    expect(guideForPath("/")).toBeNull();
  });
});

describe("searching the guides", () => {
  const first = (q: string) => searchGuides(searchEntries(), q)[0]?.slug;

  it.each([
    ["how do I send a reminder?", "invite-people"],
    ["who can see my answers", "answer-a-survey"],
    ["asana", "action-plan"],
    ["pdf for leaders", "share-a-report"],
    ["baseline", "readiness"],
    ["reopen a survey", "close-and-rerun"],
    ["what can managers see", "manager-view"],
    ["9-box", "nine-box"],
    ["gdpr", "privacy-settings"],
    ["people without email", "use-access-codes"],
    ["import people from a csv", "people-and-teams"],
    ["sign in link expired", "invite-colleagues"],
    ["too many changes at once", "change-load"],
    ["chatgpt", "ai-settings"],
    ["who sees my development plan", "your-development-plan"],
    ["slack", "slack-and-teams"],
    ["did the training work", "training-impact"],
  ])("finds the right guide for: %s", (q, slug) => {
    expect(first(q)).toBe(slug);
  });
});
