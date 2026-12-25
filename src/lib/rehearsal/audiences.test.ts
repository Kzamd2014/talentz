import { describe, expect, it } from "vitest";
import { bundledTemplates } from "@/templates";
import { audiencesFrom, weakest } from "./audiences";
import { concernFor } from "./concerns";

const dims = ["Understanding why", "Capacity", "Ability and support"];
const view = (rows: Parameters<typeof audiencesFrom>[0] extends infer V ? NonNullable<V> extends { heatmap: { rows: infer R } } ? R : never : never) => ({
  dimensions: dims.map((name, n) => ({ name, score: [4.2, 2, 3][n], target: null, gap: null })),
  heatmap: { dimensions: dims, rows },
});
const doubter = { influence: 5, support: 1 };

describe("audiencesFrom", () => {
  it("shows each group's weakest areas, and joins groups that share them", () => {
    const { audiences, hiddenGroups } = audiencesFrom(
      view([
        { group: "Ops", shown: true, scores: [4.5, 2, 3] },
        { group: "Sales", shown: true, scores: [4.5, 3.1, 2.5] },
        { group: "IT", shown: true, scores: [2, 4.5, 4.5] },
      ]),
      [],
    );
    expect(audiences).toEqual([
      { title: "Ops and Sales", concerns: ["capacity", "support"], basis: ["Ops: Capacity 2.00, Ability and support 3.00", "Sales: Ability and support 2.50, Capacity 3.10"] },
      { title: "IT", concerns: ["why"], basis: ["IT: Understanding why 2.00"] },
    ]);
    expect(hiddenGroups).toBe(false);
  });

  it("never names a hidden group, and falls back to everyone", () => {
    const out = audiencesFrom(view([{ group: "Tiny team", shown: false }]), []);
    expect(JSON.stringify(out)).not.toContain("Tiny team");
    expect(out.hiddenGroups).toBe(true);
    expect(out.audiences[0]).toMatchObject({ title: "Everyone who answered", concerns: ["capacity", "support"] });
    expect(audiencesFrom(null, []).audiences[0]).toMatchObject({ concerns: expect.arrayContaining(["why", "belief"]), basis: [] });
  });

  it("never guesses about one doubter on the map, only about two or more", () => {
    const one = audiencesFrom(null, [doubter, { influence: 5, support: 4 }]);
    expect(one.oneToOne).toBe(true);
    expect(one.audiences).toHaveLength(1);
    const two = audiencesFrom(null, [doubter, doubter]);
    expect(two.oneToOne).toBe(false);
    expect(two.audiences[1].title).toBe("Influential people with doubts");
  });

  it("uses the lowest area when all are ready, and skips withheld scores and unknown areas", () => {
    expect(weakest([{ name: "Capacity", score: 4.6 }, { name: "Understanding why", score: 4.1 }]).map((w) => w.concern)).toEqual(["why"]);
    expect(weakest([{ name: "Capacity", score: null }, { name: "Recognition", score: 1 }])).toEqual([]);
  });

  it("knows every area of the bundled readiness templates", () => {
    const areas = bundledTemplates.filter((t) => t.key.includes("readiness")).flatMap((t) => t.content.competencies.map((c) => c.name));
    expect(areas.length).toBeGreaterThan(5);
    expect(areas.filter((a) => !concernFor(a))).toEqual([]);
  });
});
