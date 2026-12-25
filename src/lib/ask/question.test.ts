import { describe, expect, it } from "vitest";
import { type Catalog, type Query, readQuestion } from "./question";

const READINESS = ["Understanding why", "Ability and support", "Capacity", "Leadership backing"];
const catalog: Catalog = {
  sources: [
    {
      key: "change:rota",
      kind: "change",
      id: "rota",
      title: "New scheduling system (sample)",
      rounds: [
        { id: "r1", name: "Scheduling readiness: baseline", label: "Baseline" },
        { id: "r2", name: "Scheduling readiness: mid-point", label: "Mid-point" },
      ],
      areas: READINESS,
    },
    { key: "survey:pulse", kind: "survey", id: "pulse", title: "Quarterly pulse", rounds: [{ id: "p1", name: "Quarterly pulse", label: "April 2026" }], areas: ["Growth", "Support"] },
    { key: "change:teams", kind: "change", id: "teams", title: "New team structure", rounds: [], areas: [] },
  ],
  groups: ["Operations", "Sales"],
};
const read = (q: string, people: string[] = []) => readQuestion(q, catalog, people);
const query = (q: string): Query => {
  const r = read(q);
  if (!r.ok) throw new Error(`refused: ${r.reason}`);
  return r.query;
};

describe("readQuestion", () => {
  it.each([
    ["Which groups are least ready, and why?", { topic: "groups", order: "low", areas: [], changesOnly: true }],
    ["which teams are most ready", { topic: "groups", order: "high" }],
    ["who is least ready?", { topic: "groups" }],
    ["Which areas are furthest below target?", { topic: "areas", order: "low", byGap: true, changesOnly: false }],
    ["Which themes are lowest?", { topic: "areas" }],
    ["What themes come up?", { topic: "themes" }],
    ["What are people's comments about?", { topic: "themes" }],
    ["What are the lowest statements?", { topic: "statements" }],
    ["Has the quarterly pulse improved?", { topic: "movement", sources: ["survey:pulse"], sinceStart: false }],
    ["What moved in New scheduling system since the first round?", { topic: "movement", sources: ["change:rota"], sinceStart: true }],
    ["Which change is least ready?", { topic: "compare", changesOnly: true }],
    ["Which groups have several changes at once?", { topic: "load" }],
    ["How is adoption going in scheduling?", { topic: "adoption", sources: ["change:rota"] }],
    ["How many people answered the quarterly pulse?", { topic: "responses", sources: ["survey:pulse"] }],
    ["How is Sales doing?", { topic: "overview", groups: ["Sales"] }],
    ["How was scheduling at the baseline?", { topic: "overview", round: "r1" }],
    ["how is capacity in the scheduling change", { topic: "groups", areas: ["Capacity"], sources: ["change:rota"] }],
  ] as [string, Partial<Query>][])("%s", (q, expected) => expect(query(q)).toMatchObject(expected));

  it("takes areas only from the surveys it names", () => {
    expect(query("Do people support the scheduling system?").areas).toEqual(["Ability and support"]);
    expect(query("How is support in the quarterly pulse?").areas).toEqual(["Support"]);
    // "Why" on its own is a question, not an area.
    expect(query("Why is scheduling low?").areas).toEqual([]);
  });

  it("doesn't read a source's name as a topic", () => {
    expect(query("How is the new team structure?")).toMatchObject({ topic: "overview", sources: ["change:teams"] });
  });

  it.each([
    ["Who said the workload is too high?", "who-said"],
    ["Who hasn't answered?", "who-said"],
    ["Whose comment was that?", "who-said"],
    ["Which person scored lowest?", "person"],
    ["Which managers are worst?", "person"],
    ["How is Priya doing?", "unknown-name"],
    ["Is Priya's team ready?", "unknown-name"],
    ["Who is in the succession plan?", "talent"],
    ["Who are our high potentials?", "talent"],
    ["Are we better than our industry?", "benchmark"],
    ["What's the weather?", "unclear"],
  ])("refuses: %s", (q, reason) => expect(read(q)).toMatchObject({ ok: false, reason }));

  it("notices a name on the people list in any case, and says which words it didn't use", () => {
    expect(read("how is priya doing", ["Priya Nair"])).toMatchObject({ ok: false, reason: "unknown-name", word: "priya" });
    // Without the list (pseudonymous mode) every unknown name reads the same.
    expect(read("how is priya doing")).toMatchObject({ ok: true, unused: ["priya"] });
    expect(read("how is zorblax doing")).toMatchObject({ ok: true, unused: ["zorblax"] });
  });

  it("reads a listed name as a person even when it is also a plain word", () => {
    expect(read("How is Rose doing?", ["Rose Tan"])).toMatchObject({ ok: false, reason: "unknown-name" });
    expect(read("how is jose doing?", ["José García"])).toMatchObject({ ok: false, word: "jose" });
    expect(read("Will Sales be ready?", ["Will Sales"])).toMatchObject({ ok: true });
  });

  it("copes with odd input", () => {
    for (const q of ["", "???", "a".repeat(300), "(((", "\\d+ [a-z", "WHICH GROUPS ARE LEAST READY"]) expect(() => read(q)).not.toThrow();
    expect(query("WHICH GROUPS ARE LEAST READY").topic).toBe("groups");
    expect(read("anything", ["", " "]).ok).toBe(false);
  });
});
