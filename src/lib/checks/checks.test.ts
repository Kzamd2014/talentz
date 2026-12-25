import { describe, expect, it } from "vitest";
import { draftChangePlan, validateChangePlan } from "@/lib/changes/plan";
import { type Answer, CHECK_KINDS, type CheckAnswers, type CheckKind, questionsIn, readAnswers } from "./questions";
import { checkGaps, checkResult, togetherWords } from "./result";

const all = (kind: CheckKind, answer: Answer, over: CheckAnswers = {}): CheckAnswers => ({
  ...Object.fromEntries(questionsIn(kind).map((q) => [q.key, answer])),
  ...over,
});

describe("reading answers", () => {
  it("needs a known answer to every question and keeps nothing else", () => {
    const typed = Object.fromEntries(questionsIn("risk").map((q) => [q.key, "1"]));
    expect(readAnswers("risk", { ...typed, reach: "unsure", orgId: "x" })).toEqual({ ok: true, answers: all("risk", 1, { reach: "unsure" }) });
    expect(readAnswers("risk", { ...typed, depth: "3", trust: undefined })).toEqual({ ok: false, missing: ["depth", "trust"] });
  });
});

describe("a check's result", () => {
  it("takes the weakest area as the whole", () => {
    expect(checkResult("sponsor", all("sponsor", 0)).words).toBe("Strong sponsor support");
    const weak = checkResult("sponsor", all("sponsor", 0, { time: 2, budget: 2, priority: 1 }));
    expect(weak).toMatchObject({ overall: 2, words: "Weak sponsor support" });
    expect(weak.areas.map((a) => a.words)).toEqual(["In place", "In place", "Missing"]);
  });

  it("doesn't let one small gap or one good answer decide an area", () => {
    expect(checkResult("sponsor", all("sponsor", 0, { present: 1 })).overall).toBe(0);
    expect(checkResult("risk", all("risk", 0, { past: 2 })).overall).toBe(1);
    expect(checkResult("risk", all("risk", 2, { past: 1 })).areas[1].words).toBe("High");
  });

  it("never calls a check good while something is not sure, but still reports a known gap", () => {
    expect(checkResult("risk", all("risk", 0, { past: "unsure" }))).toMatchObject({ overall: "unknown", words: "Not known yet", unsure: 1 });
    expect(checkResult("risk", all("risk", "unsure")).areas.every((a) => a.level === "unknown")).toBe(true);
    expect(checkResult("risk", all("risk", 2, { past: "unsure" })).overall).toBe(2);
  });

  it("reads the two together only when both are known", () => {
    const sponsor = checkResult("sponsor", all("sponsor", 2));
    expect(togetherWords(sponsor, checkResult("risk", all("risk", 2)))).toContain("without the backing");
    expect(togetherWords(sponsor, checkResult("risk", all("risk", "unsure")))).toBeNull();
    expect(togetherWords(sponsor, null)).toBeNull();
  });
});

describe("gaps", () => {
  it("lists clear gaps first, then partial ones, then things to find out", () => {
    const gaps = checkGaps({ sponsor: all("sponsor", 0, { present: 1, budget: "unsure" }), risk: all("risk", 0, { pace: 2 }) });
    expect(gaps.map((g) => [g.id, g.weight])).toEqual([
      ["check-risk-pace", 2],
      ["check-sponsor-present", 1],
      ["check-sponsor-budget-ask", 0],
    ]);
  });

  it("gives every action a unique id a plan accepts, and keeps sponsor actions private", () => {
    for (const answer of [2, "unsure"] as const) {
      const actions = checkGaps({ sponsor: all("sponsor", answer), risk: all("risk", answer) }).map((g) => g.action);
      expect(new Set(actions.map((a) => a.id)).size).toBe(actions.length);
      // Leaders may read the plan: it never says what was answered, or that there is a check.
      for (const a of actions) expect(`${a.title} ${a.detail}`).not.toMatch(/not sure|not yet|the (risk|sponsor) check/i);
      const checked = validateChangePlan({ items: actions });
      expect(checked.ok && checked.plan.items.map((i) => i.id).sort()).toEqual(actions.map((a) => a.id).sort());
      expect(actions.filter((a) => a.stakeholder).length).toBe(questionsIn("sponsor").length);
    }
  });

  it("adds only the clearest gaps to a fresh draft plan", () => {
    const inputs = { goLiveDate: null, readiness: null, suggestions: new Map(), stakeholders: [], adoption: [] };
    const gaps = checkGaps({ sponsor: all("sponsor", 2), risk: all("risk", 1) });
    const ids = draftChangePlan({ ...inputs, checks: gaps }).items.flatMap((i) => (i.id ? [i.id] : []));
    expect(ids).toHaveLength(3);
    expect(ids.every((id) => id.startsWith("check-sponsor-"))).toBe(true);
    expect(draftChangePlan({ ...inputs, checks: checkGaps({ risk: all("risk", 1) }) }).items.some((i) => i.id)).toBe(false);
  });

  it("uses plain, original questions with an answer for each score", () => {
    const questions = CHECK_KINDS.flatMap(questionsIn);
    expect(new Set(questions.map((q) => q.question)).size).toBe(questions.length);
    for (const q of questions) expect(q.question).not.toMatch(/active and visible|coalition|sponsorship|ADKAR/i);
  });
});
