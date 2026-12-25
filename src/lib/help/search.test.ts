import { describe, expect, it } from "vitest";
import { type SearchEntry, searchGuides, searchTerms } from "./search";

const entry = (slug: string, title: string, text: string, heading = "Steps", keywords = ""): SearchEntry => ({
  slug,
  title,
  summary: "",
  keywords,
  parts: [
    { id: null, heading: "", text: "" },
    { id: "steps", heading, text },
  ],
});
const entries = [
  entry("a", "Invite people", "Paste email addresses.", "Send reminders"),
  entry("b", "Close a survey", "Freeze the results. People see a page.", "Reopen it", "finish"),
];
const slugs = (q: string) => searchGuides(entries, q).map((r) => r.slug);

describe("searchGuides", () => {
  it("puts a match in the title before one in the text", () => {
    expect(slugs("people")).toEqual(["a", "b"]);
  });
  it("ignores filler words, capitals and plurals", () => {
    expect(searchTerms("How do I close my Surveys?")).toEqual(["close", "survey"]);
    expect(slugs("How do I close my Surveys?")).toEqual(["b"]);
  });
  it("finds the start of a word while someone is typing", () => {
    expect(slugs("remin")).toEqual(["a"]);
  });
  it("points to the part that matches", () => {
    expect(searchGuides(entries, "reminder")[0].part).toEqual({ id: "steps", heading: "Send reminders" });
    expect(searchGuides(entries, "invite")[0].part).toBeNull();
  });
  it("falls back to the guides with the most of the words", () => {
    expect(slugs("reopen zebra")).toEqual(["b"]);
  });
  it("finds nothing for nothing", () => {
    expect(slugs("zebra")).toEqual([]);
    expect(slugs("  ")).toEqual([]);
  });
});
