import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effectSentence, peopleInPlan, type PlanRole, thinCover, whatIf, whatIfSummary } from "./what-if";

const person = (id: string) => ({ id, label: id.toUpperCase(), team: null });
const succ = (id: string, readiness: PlanRole["successors"][number]["readiness"]) => ({ personId: id, label: id.toUpperCase(), team: null, readiness });

/** Ana holds Ops; Ben is its only ready-now cover, holds Quality, and is named for Sales too. */
const roles: PlanRole[] = [
  { id: "ops", title: "Ops", team: null, holder: person("ana"), successors: [succ("ben", "ready_now"), succ("cy", "one_to_two_years")] },
  { id: "quality", title: "Quality", team: null, holder: person("ben"), successors: [] },
  { id: "sales", title: "Sales", team: null, holder: null, successors: [succ("ben", "three_plus_years"), succ("cy", "ready_now")] },
];

describe("succession what-ifs", () => {
  it("lists each person in the plan once", () => {
    expect(peopleInPlan(roles).map((p) => p.id)).toEqual(["ana", "ben", "cy"]);
  });

  it("finds thin cover today", () => {
    const thin = thinCover(roles);
    expect(thin.severalRoles.map((p) => [p.id, p.roles.map((r) => r.id)])).toEqual([["ben", ["ops", "sales"]], ["cy", ["ops", "sales"]]]);
    expect(thin.noSuccessor.map((r) => r.id)).toEqual(["quality"]);
    expect(thin.onlyLater).toEqual([]);
    expect(thin.oneReadyNow.map((r) => [r.id, r.person])).toEqual([["ops", "BEN"], ["sales", "CY"]]);
  });

  it("opens held roles and drops cover everywhere when someone leaves", () => {
    const before = structuredClone(roles);
    const w = whatIf(roles, "ben", null)!;
    expect(w.effects.map((e) => [e.id, e.kind, e.before, e.after])).toEqual([
      ["quality", "opens", { readyNow: 0, readyLater: 0 }, { readyNow: 0, readyLater: 0 }],
      ["ops", "loses", { readyNow: 1, readyLater: 1 }, { readyNow: 0, readyLater: 1 }],
      ["sales", "loses", { readyNow: 1, readyLater: 1 }, { readyNow: 1, readyLater: 0 }],
    ]);
    expect(w.before).toEqual({ open: 1, noReadyNow: 1, noSuccessor: 1 });
    expect(w.after).toEqual({ open: 2, noReadyNow: 2, noSuccessor: 1 });
    expect(whatIfSummary(w)).toBe("If BEN left: 1 key role would open, 1 role would no longer have anyone ready now and 1 other role would have one fewer successor.");
    expect(w.effects.map(effectSentence)).toEqual([
      "This role would be open. No successor would be named.",
      "This role would lose a named successor. No one would be ready now.",
      "This role would lose a named successor. 1 successor ready now.",
    ]);
    expect(roles).toEqual(before);
  });

  it("shows what else the remaining cover holds or is named for", () => {
    const [ops] = whatIf(roles, "ana", null)!.effects;
    expect(ops.cover.map((c) => [c.personId, c.holds, c.alsoNamedFor])).toEqual([
      ["ben", ["Quality"], ["Sales"]],
      ["cy", [], ["Sales"]],
    ]);
  });

  it("moves someone into a role: their old role opens, other nominations stay", () => {
    const w = whatIf(roles, "ben", "ops")!;
    expect(w.effects.map((e) => [e.id, e.kind, e.currentHolder])).toEqual([["quality", "opens", null], ["ops", "fills", "ANA"]]);
    expect(w.stillNamedFor).toEqual(["Sales"]);
    expect(w.after).toEqual({ open: 2, noReadyNow: 2, noSuccessor: 1 });
    expect(effectSentence(w.effects[1])).toContain("doesn't assume where they go");
    expect(whatIf(roles, "ben", "sales")!.after.open).toBe(1);
  });

  it("says so when nothing else changes", () => {
    const alone: PlanRole[] = [{ ...roles[2], successors: [succ("cy", "one_to_two_years")] }];
    expect(whatIfSummary(whatIf(alone, "cy", "sales")!)).toBe("If CY moved into Sales, no other key role would open or lose cover.");
  });

  it("only says other roles when some were already mentioned", () => {
    const plan: PlanRole[] = [{ ...roles[2], successors: [succ("ben", "three_plus_years"), succ("cy", "ready_now")] }];
    expect(whatIfSummary(whatIf(plan, "ben", null)!)).toBe("If BEN left: 1 role would have one fewer successor.");
    const later: PlanRole[] = [{ ...roles[2], successors: [succ("ben", "three_plus_years"), succ("cy", "one_to_two_years")] }];
    expect(effectSentence(whatIf(later, "ben", null)!.effects[0])).toBe("This role would lose a named successor. As today, no one is ready now.");
  });

  it("refuses people outside the plan, unknown roles and a move into their own role", () => {
    expect(whatIf(roles, "zed", null)).toBeNull();
    expect(whatIf(roles, "ana", "nope")).toBeNull();
    expect(whatIf(roles, "ana", "ops")).toBeNull();
  });

  it("keeps the choice in the browser: no address, request, storage or server action", () => {
    const view = readFileSync("src/app/dashboard/succession/what-if/what-if-view.tsx", "utf8");
    expect(view).not.toMatch(/fetch\(|useRouter|searchParams|localStorage|sessionStorage|<form|actions"/);
    // Which role links show depends on the choice, so none may load ahead of a click.
    expect(view.match(/<Link /g)?.length).toBe(view.match(/prefetch=\{false\}/g)?.length);
  });
});
