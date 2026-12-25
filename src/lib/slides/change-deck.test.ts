import { describe, expect, it } from "vitest";
import type { ChangeReport } from "@/lib/data/change-report";
import { allText } from "@/test/unzip";
import { changeDeck } from "./change-deck";
import { pptx } from "./pptx";

const row = (name: string, before: number, after: number) => ({ name, before, after, change: Math.round((after - before) * 100) / 100 });
const report: ChangeReport = {
  name: "New rota",
  description: "One rota for\nall sites.",
  startDate: "2026-09-01",
  goLiveDate: "2027-03-01",
  showsMap: false,
  rounds: [
    { id: "a", name: "A", label: "Baseline", state: "ready", responses: 9, overall: 2.9 },
    { id: "b", name: "B", label: "Mid-point", state: "ready", responses: 11, overall: 3.4 },
  ],
  steps: [{ from: "a", to: "b", state: "ready", overall: row("Overall", 2.9, 3.4), rows: [row("Capacity", 2.5, 3)] }],
  latest: { id: "b", round: "Mid-point", responses: 11, overall: 3.4, dimensions: [{ name: "Capacity", score: 3, target: 3.5, gap: 0.5 }, { name: "Clarity", score: 3.8, target: null, gap: null }] },
  markers: [{ date: "2026-09-15", label: "Baseline" }],
  affected: [{ group: "Ward staff", people: 1200, size: 3, most: ["Daily tasks", "Place and hours"] }, { group: "Payroll", people: null, size: 1, most: ["Tools and systems", "Skills needed", "Goals"] }],
  affectedLeftOut: 0,
  adoption: [
    { name: "Teams using it", unit: "%", target: 80, values: [{ date: "2026-10-01", value: 20 }, { date: "2026-11-01", value: 41 }] },
    { name: "Not started", unit: null, target: null, values: [] },
  ],
  plan: { updatedAt: new Date(0), leftOut: 1, progress: { one: { status: "done", doneOn: "2027-03-03" } }, content: { items: [{ id: "one", stage: "launch", title: "Brief managers", owner: "Ana", due: "2027-03-15" }] } },
  stakeholders: null,
};
const titles = (r: ChangeReport) => changeDeck(r, "Org A").slides.map((s) => s.title);

describe("a change report as slides", () => {
  it("covers readiness, adoption and the plan, with a finding in each title", () => {
    expect(titles(report)).toEqual([
      "New rota",
      "Readiness round by round",
      "Overall readiness is up 0.50 since Baseline",
      "Capacity has the lowest score, at 3.00",
      "Who is affected, and how much",
      "Adoption: Teams using it",
      "The plan: launch",
      "How to read these results",
    ]);
    const text = allText(pptx(changeDeck(report, "Org A")));
    expect(text).toContain("39% below the target of 80%");
    expect(text).toContain("By when: Mar 15, 2027");
    expect(text).toContain("Done Mar 3, 2027");
    // Dates go in the chart's workbook as dates: October 1, 2026.
    expect(text).toContain('<c r="A2" s="1"><v>46296</v></c>');
  });

  it("lists every adoption value in the notes when the table can't hold them all", () => {
    const values = Array.from({ length: 12 }, (_, n) => ({ date: `2026-${String(n + 1).padStart(2, "0")}-01`, value: 11 + n }));
    const notes = changeDeck({ ...report, adoption: [{ name: "Teams using it", unit: "%", target: 80, values }] }, "Org A").slides.find((s) => s.title.startsWith("Adoption"))!.notes;
    for (const v of values) expect(notes).toContain(`: ${v.value}%`);
  });

  it("says a round is hidden without how many answered, and shows no movement", () => {
    const hidden: ChangeReport = { ...report, rounds: [report.rounds[0], { id: "b", name: "B", label: "Mid-point", state: "locked", responses: 3, needed: 5 }], steps: [{ from: "a", to: "b", state: "withheld" }] };
    const text = allText(pptx(changeDeck(hidden, "Org A")));
    expect(text).toContain("Under 5 responses");
    expect(text).not.toMatch(/\b3 (so far|people|responses)/);
    expect(titles(hidden).join()).not.toContain("since Baseline");
  });

  it("lists affected groups with their size, over as many slides as they need", () => {
    const text = allText(pptx(changeDeck(report, "Org A")));
    for (const shown of ["Ward staff", "1,200", "Large", "Daily tasks, Place and hours", "not survey answers", "Not recorded", "Tools and systems, Skills needed and 1 more", "What changes most for Payroll: Tools and systems, Skills needed, Goals."]) expect(text).toContain(shown);
    const many = Array.from({ length: 9 }, (_, n) => ({ group: `Team ${n}`, people: null, size: 2, most: ["Goals"] }));
    expect(titles({ ...report, affected: many }).filter((t) => t.startsWith("Who is affected"))).toEqual(["Who is affected, and how much (1 of 2)", "Who is affected, and how much (2 of 2)"]);
    expect(titles({ ...report, affected: [] }).join()).not.toContain("Who is affected");
  });

  it("names stakeholders only when the report includes the map", () => {
    expect(titles(report)).not.toContain("Where stakeholders stand");
    const withMap = { ...report, showsMap: true, stakeholders: [{ name: "Ward manager", influence: 5, support: 1, focus: true }] };
    expect(titles(withMap)).toContain("Where stakeholders stand");
    expect(allText(pptx(changeDeck(withMap, "Org A")))).toContain("Ward manager");
  });

  it("still makes a cover and the plan before any round can be shown", () => {
    expect(titles({ ...report, rounds: [], steps: [], latest: null, affected: [], adoption: [] })).toEqual(["New rota", "The plan: launch", "How to read these results"]);
  });
});
