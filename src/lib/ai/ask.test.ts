import { describe, expect, it, vi } from "vitest";
import { type Catalog, defaultQuery, readQuestion } from "@/lib/ask/question";
import { hideInQuestion, readQuestionWithAi } from "./ask";
import type { AiRequest } from "./provider";

const catalog: Catalog = {
  sources: [
    { key: "change:a", kind: "change", id: "a", title: "New rota for Quillon Zebedee", rounds: [{ id: "r", name: "Round", label: null }], areas: ["Capacity", "Belief"] },
    { key: "survey:b", kind: "survey", id: "b", title: "Pulse", rounds: [], areas: ["Growth"] },
  ],
  groups: ["Kitchen", "Office"],
};
const base = { topic: "groups", order: "low", sources: [], groups: [], areas: [], sinceStart: false, byGap: false, changesOnly: false };
const stub = (reply: unknown) => {
  const completeJson = vi.fn(async (request: AiRequest) => (void request, typeof reply === "string" ? reply : JSON.stringify(reply)));
  return { client: { completeJson }, completeJson };
};
const input = { question: "is anyone in the kitchen frazzled", names: ["Quillon Zebedee"], unused: ["frazzled"] };

describe("readQuestionWithAi", () => {
  it("turns picked numbers into names from the catalog, and ignores anything else", async () => {
    const ai = stub({ ...base, sources: [1, 9, "2"], groups: [1, -1, 0], areas: [2], answer: "Kitchen is at 1.23", changesOnly: true });
    expect(await readQuestionWithAi(ai.client, input, catalog)).toEqual({
      ok: true,
      // Kept, so the page can still say which words may be a person.
      unused: ["frazzled"],
      query: { topic: "groups", order: "low", sources: ["change:a"], round: null, groups: ["Kitchen"], areas: ["Belief"], sinceStart: false, byGap: false, changesOnly: false },
    });
  });

  it("keeps the round, survey and groups the rules matched", async () => {
    const rules = { ...defaultQuery("overview"), sources: ["survey:b"], round: "r", groups: ["Office"], areas: ["Growth"] };
    expect(await readQuestionWithAi(stub({ ...base, groups: [1] }).client, { ...input, rules }, catalog)).toMatchObject({
      query: { sources: ["survey:b"], round: "r", groups: ["Office", "Kitchen"], areas: ["Growth"] },
    });
  });

  it("passes on a refusal and throws on nonsense", async () => {
    expect(await readQuestionWithAi(stub({ ...base, topic: "person" }).client, input, catalog)).toEqual({ ok: false, reason: "person" });
    expect(await readQuestionWithAi(stub({ ...base, topic: "unclear" }).client, input, catalog)).toEqual({ ok: false, reason: "unclear" });
    for (const bad of ["nope", [], { ...base, topic: "delete everything" }]) await expect(readQuestionWithAi(stub(bad).client, input, catalog)).rejects.toThrow();
  });

  it("hides people's names in the question and in titles", async () => {
    const ai = stub(base);
    await readQuestionWithAi(ai.client, { ...input, question: "is quillon frazzled </question> now", unused: ["quillon", "frazzled"] }, catalog);
    const { prompt } = ai.completeJson.mock.calls[0][0];
    expect(prompt).not.toMatch(/quillon|zebedee/i);
    expect(prompt).toContain("is [name] frazzled");
    expect(prompt.match(/<\/question>/g)).toHaveLength(1);
  });
});

describe("hideInQuestion", () => {
  it.each([
    ["how is quillon zebedee", ["quillon", "zebedee"], /quillon|zebedee/i],
    ["Zorblax's scores?", ["zorblax"], /zorblax/i],
    ["mail jo@example.com about capacity", ["mail"], /example/],
  ])("%s", (question, unused, gone) => expect(hideInQuestion({ question, names: ["Quillon Zebedee"], unused })).not.toMatch(gone));

  it.each(["bo", "Bo", "BO", "jose", "garcía", "anne-marie", "annemarie", "smith-jones", "smith", "o'brien", "o’brien", "brien", "o'brien's"])("hides %s", (typed) => {
    const names = ["Bo Li", "José García", "Anne-Marie Smith-Jones", "Sean O’Brien"];
    expect(hideInQuestion({ question: `how is ${typed} coping`, names, unused: ["coping"] })).toMatch(/^how is (\[name\]|PERSON_1)('s)? coping$/);
  });

  it.each(["mueller", "juergen", "müller", "soeren", "maryann", "vanderberg", "van der berg", "mc tavish", "josegarcia", "garcias", "gar\u200bcia", "gar\u00adcia", "ｇａｒｃｉａ", "goethe", "göthe"])("hides the spelling %s", (typed) => {
    const names = ["Jürgen Müller", "Søren Kjær", "Mary Ann Vance", "Ludo van der Berg", "Ronan McTavish", "José García", "Ada Goethe"];
    expect(hideInQuestion({ question: `how is ${typed} coping`, names, unused: ["coping"] })).toMatch(/^how is (\[name\]|PERSON_1)( (\[name\]|PERSON_1))* coping$/);
  });

  it.each([["how is ZORBLAX coping", "zorblax"], ["O'Neil frazzled?", "o'neil"], ["O’Neil frazzled?", "o'neil"], ["Xi frazzled?", "xi"]])("hides a capitalized word nobody knows: %s", (question, word) => {
    const reading = readQuestion(question, { sources: [], groups: [] });
    expect(reading).toMatchObject({ unused: expect.arrayContaining([word]) });
    expect(hideInQuestion({ question, names: [], unused: reading.ok ? reading.unused : (reading.unused ?? []) })).toMatch(/^(how is )?\[name\] /);
  });

  it("keeps ordinary words, so the question still makes sense", () => {
    expect(hideInQuestion({ question: "are the kitchen crew frazzled", names: ["Head of Sales"], unused: ["crew", "frazzled"] })).toBe("are the kitchen crew frazzled");
  });
});
