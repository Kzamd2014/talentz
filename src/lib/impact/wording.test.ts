import { describe, expect, it } from "vitest";
import type { ImpactSeries } from "@/lib/data/impact";
import { chartSummary, headlineCards, inTen, whatMoved } from "./wording";

const pt = (value: number, at: string, label = at) => ({ sourceId: `s-${at}`, label, at: `${at}T12:00:00.000Z`, value });
const base = { changeId: null, target: null, href: "/x" };

const survey = (title: string, a: number, b: number, parts?: ImpactSeries["parts"]): ImpactSeries => ({
  ...base,
  key: `survey:${title}`,
  kind: "survey",
  title,
  unit: "score",
  points: [pt(a, "2026-03-15"), pt(b, "2026-11-16")],
  parts,
});

describe("whatMoved", () => {
  it("uses the approved sentences, biggest score change first", () => {
    const moved = whatMoved([
      survey("Pulse", 3.6, 3.35),
      survey("Engagement", 3.4, 3.8, [
        { name: "Trust", points: [pt(3, "2026-03-15"), pt(3.55, "2026-11-16")] },
        { name: "Voice", points: [pt(3, "2026-03-15"), pt(3.1, "2026-11-16")] },
      ]),
      survey("Wellbeing", 3.6, 3.65),
    ]).map((m) => m.text);
    expect(moved).toEqual([
      "**Trust** in Engagement moved most, up 0.55 since March 2026.",
      "**Engagement** rose from 3.40 to 3.80 (+0.40) between March 2026 and November 2026.",
      "**Pulse** fell from 3.60 to 3.35 (\u22120.25) between March 2026 and November 2026.",
      "**Wellbeing** held steady at about 3.65 between March 2026 and November 2026.",
    ]);
  });

  it("words readiness, adoption, cohorts, reviews and bench strength", () => {
    const moved = whatMoved([
      { ...base, key: "r", kind: "readiness", title: "New CRM", unit: "score", points: [pt(2.9, "2026-09-15"), pt(3.5, "2026-11-16")] },
      { ...base, key: "a", kind: "adoption", title: "Weekly logins", unit: "value", valueUnit: "%", target: 80, points: [pt(55, "2026-10-01"), pt(72, "2026-11-01")] },
      { ...base, key: "a2", kind: "adoption", title: "Training done", unit: "value", valueUnit: "%", target: 80, points: [pt(81, "2026-11-01")] },
      { ...base, key: "c", kind: "cohort", title: "Leaders", unit: "score", points: [pt(3.5, "2026-12-01", "Previous round"), pt(3.8, "2026-12-01", "Latest round")] },
      { ...base, key: "t", kind: "review", title: "Top row", unit: "share", points: [pt(0.2, "2026-06-01", "Mid-year"), pt(0.3, "2026-12-01", "Year-end")] },
      { ...base, key: "b", kind: "bench", title: "Bench", unit: "roles", target: 6, noSuccessor: 2, points: [pt(2, "2026-03-01"), pt(4, "2026-12-01")] },
    ]).map((m) => m.text);
    expect(moved).toEqual([
      "Readiness for **New CRM** rose from 2.90 to 3.50 between the September 2026 and November 2026 rounds.",
      "Across **Leaders**, average 360 scores rose from 3.50 to 3.80 between rounds.",
      "**Weekly logins** is at 72% against a target of 80%, up from 55% in October 2026.",
      "**Training done** reached its target of 80% in November 2026.",
      "In **Year-end**, 3 in 10 people were placed in the top row of the 9-box, up from 2 in 10 in Mid-year.",
      "4 of 6 key roles have a successor ready now, up from 2 in March 2026.",
      "2 key roles have no successor named yet.",
    ]);
  });
});

describe("headlineCards", () => {
  it("shows the biggest changes, bench strength and adoption, at most four", () => {
    const cards = headlineCards([
      survey("Engagement", 3.4, 3.8),
      survey("Pulse", 3.6, 3.35),
      survey("Wellbeing", 3.6, 3.65),
      { ...base, key: "b", kind: "bench", title: "Bench", unit: "roles", target: 6, points: [pt(4, "2026-12-01")] },
      { ...base, key: "a", kind: "adoption", title: "Weekly logins", unit: "value", valueUnit: "%", target: 80, points: [pt(72, "2026-11-01")] },
    ]).map((c) => c.text);
    expect(cards).toEqual([
      "Engagement up 0.40 since March 2026",
      "Pulse down 0.25 since March 2026",
      "4 of 6 key roles have a successor ready now",
      "Weekly logins: 72% of the 80% target",
    ]);
    expect(headlineCards([survey("Wellbeing", 3.6, 3.65)]).map((c) => c.text)).toEqual(["Wellbeing steady since March 2026"]);
  });
});

describe("chartSummary and inTen", () => {
  it("summarises a chart for screen readers and the table view", () => {
    expect(chartSummary(survey("Engagement", 3.4, 3.8))).toBe("Engagement average by round: 3.40 in March 2026, 3.80 in November 2026.");
    expect(inTen(0.26)).toBe("3 in 10");
  });
});
