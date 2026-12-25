import { describe, expect, it } from "vitest";
import { allText, unzip } from "@/test/unzip";
import { slidesFileName } from "./file";
import { clip, pages } from "./parts";
import { pptx } from "./pptx";
import { type ResultsDeckInput, resultsDeck } from "./results-deck";
import { workbook } from "./workbook";

const input: ResultsDeckInput = {
  orgName: "Org & Co",
  name: "Spring <pulse>",
  label: "theme",
  round: 2,
  responses: 12,
  overall: 3.4,
  summary: [{ text: "12 people answered.", strong: true }],
  sections: [
    { name: "Support", target: 4, mean: 4.2, gap: -0.2 },
    { name: "Clarity", target: 4, mean: 3.1, gap: 0.9 },
    { name: "Growth", target: null, mean: null, gap: null },
  ],
  gaps: [
    { name: "Clarity", target: 4, mean: 3.1, gap: 0.9 },
    { name: "Support", target: 4, mean: 4.2, gap: -0.2 },
  ],
  change: { state: "ready", round: 1, responses: 10, overall: { before: 3.6, after: 3.4, change: -0.2 }, rows: [{ name: "Clarity", before: null, after: 3.1, change: null }] },
  groups: [{ name: "Sales", responses: 6, sections: { Support: 4.4, Clarity: 2.9 } }],
  hiddenGroups: ["Legal"],
  themes: [{ name: "Workload", count: 7 }, { name: "Pay", count: null }],
  plan: [{ title: "Agree priorities", detail: "Monday\nmeeting", owner: "Ana", due: "May" }],
  publishedQuestions: false,
};
const titles = (i: ResultsDeckInput) => resultsDeck(i).slides.map((s) => s.title);

describe("survey results as slides", () => {
  it("tells the story in order, with a finding in each title", () => {
    expect(titles(input)).toEqual([
      "Spring <pulse>",
      "The results at a glance",
      "Clarity is furthest below its target",
      "The overall score is down 0.20 since round 1",
      "Scores by group",
      "People wrote most about workload",
      "What we plan to do",
      "How to read these results",
    ]);
  });

  it("says things in words, not only in color", () => {
    const text = allText(pptx(resultsDeck(input)));
    expect(text).toContain("2.90 (below)");
    expect(text).toContain('descr="Table of the score and target out of 5 for each theme."');
    expect(text).toMatch(/name="Action 1 card"><a:extLst>.{0,120}decorative/);
  });

  it("leaves out slides there is nothing to show for", () => {
    const bare = { ...input, gaps: [], sections: input.sections.map((s) => ({ ...s, target: null, gap: null })), change: { state: "withheld" as const, round: 1 }, groups: [], themes: [], plan: [] };
    expect(titles(bare)).toEqual(["Spring <pulse>", "The results at a glance", "Scores by theme, lowest first", "How to read these results"]);
    expect(allText(pptx(resultsDeck(bare)))).not.toContain("Legal");
  });

  it("doesn't call a theme the most common when another has as many", () => {
    expect(titles({ ...input, themes: [{ name: "Pay", count: 7 }, { name: "Workload", count: 7 }] })).toContain("What people wrote about");
  });

  it("writes well-formed parts, with each chart's figures in its own workbook", () => {
    const parts = unzip(pptx(resultsDeck(input)));
    for (const [name, text] of parts) {
      const doc = new DOMParser().parseFromString(text, "application/xml");
      expect(doc.querySelector("parsererror"), name).toBeNull();
    }
    // Every link inside the file goes to a part that is there.
    for (const [name, text] of parts) {
      if (!name.endsWith(".rels") || name.includes("!")) continue;
      const folder = name.replace(/_rels\/[^/]+$/, "");
      for (const [, target] of text.matchAll(/Target="([^"]+)"/g)) {
        const path = new URL(target, `file:///${folder}`).pathname.slice(1);
        expect([...parts.keys()].some((k) => k === path || k.startsWith(`${path}!`)), `${name} to ${path}`).toBe(true);
      }
    }
    const sheet = parts.get("ppt/embeddings/Microsoft_Excel_Sheet1.xlsx!xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain("Clarity");
    expect(sheet).toContain("<v>3.1</v>");
  });

  it("says nothing about who made it or when", () => {
    const parts = unzip(pptx(resultsDeck(input)));
    expect(parts.get("docProps/core.xml")).toContain("<dc:creator>Talentz</dc:creator>");
    expect(parts.get("docProps/core.xml")).not.toMatch(/created|modified|lastModifiedBy/);
    expect(pptx(resultsDeck(input)).equals(pptx(resultsDeck(input)))).toBe(true);
  });

  it("splits long lists evenly and cuts long text at a word", () => {
    expect(pages([1, 2, 3, 4, 5, 6], 5)).toEqual([[1, 2, 3], [4, 5, 6]]);
    expect(pages([], 5)).toEqual([]);
    expect(clip("Agree the top three priorities", 20)).toBe("Agree the top three\u2026");
    const many = { ...input, sections: Array.from({ length: 20 }, (_, n) => ({ name: `Theme ${n}`, target: 4, mean: 3, gap: 1 })) };
    expect(titles(many).filter((t) => t.startsWith("Clarity is"))).toEqual([1, 2, 3].map((n) => `Clarity is furthest below its target (${n} of 3)`));
  });

  it("keeps text that looks like a formula as text, and drops characters XML can't hold", () => {
    const text = allText(workbook([["=HYPERLINK(1)", "a\u0007b\ud800"]]));
    expect(text).toContain('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(1)</t>');
    expect(text).toContain("ab\ufffd");
    expect(text).not.toContain("<f>");
  });

  it("names the file after the survey", () => {
    expect(slidesFileName('Équipe "pulse" / Q1')).toBe("equipe-pulse-q1.pptx");
    expect(slidesFileName("調査")).toBe("report.pptx");
  });
});
