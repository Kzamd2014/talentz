import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundledTemplates } from "@/templates";
import { PACK_LIMITS, type PackTemplate, parsePack, plainText, serializePack } from "./format";

const statement = { text: "I know what is expected of me.", allowDontKnow: true };
const survey = {
  name: "Check",
  description: "",
  for: "survey",
  sectionsAre: "themes",
  license: "CC BY 4.0",
  sections: [{ name: "Clarity", description: "", target: 4, statements: [statement], suggestedActions: ["Write it down."] }],
  openQuestions: ["What helps?"],
};
const pack = (...templates: unknown[]) => JSON.stringify({ format: "talentz-template-pack", version: 1, templates });
const errorsOf = (file: unknown) => {
  const result = parsePack(file);
  return result.ok ? [] : result.errors;
};

describe("template packs", () => {
  it("read back exactly what was written, for every bundled template", () => {
    const templates: PackTemplate[] = bundledTemplates.map((t) => ({
      name: t.name,
      description: t.description,
      kind: t.kind,
      license: t.license,
      content: {
        audience: t.content.audience ?? "team",
        competencies: t.content.competencies.map((c) => ({ ...c, items: c.items.map((i) => ({ text: i.text, allowDontKnow: i.allowDontKnow ?? true })) })),
        commentQuestions: t.content.commentQuestions,
      },
    }));
    const result = parsePack(serializePack(templates));
    expect(result.ok && result.templates).toEqual(templates);
  });

  it("the sample file is valid and has nothing to flag", () => {
    const result = parsePack(readFileSync("public/samples/template-pack-sample.json", "utf8"));
    expect(result).toMatchObject({ ok: true, notes: [[]] });
  });

  it("refuse files that aren't packs, with plain words", () => {
    expect(errorsOf(undefined)[0]).toMatch(/Choose/);
    expect(errorsOf("Name,Email")[0]).toMatch(/isn't a Talentz template file/);
    expect(errorsOf("[]")[0]).toMatch(/isn't a Talentz template file/);
    expect(errorsOf("null")[0]).toMatch(/isn't a Talentz template file/);
    expect(errorsOf(JSON.stringify({ format: "talentz-template-pack", version: 2, templates: [survey] }))[0]).toMatch(/different version/);
    expect(errorsOf(pack())[0]).toMatch(/no templates/);
    expect(errorsOf(pack(...Array(PACK_LIMITS.templates + 1).fill(survey)))[0]).toMatch(/at a time/);
    expect(errorsOf(" ".repeat(PACK_LIMITS.bytes) + pack(survey))[0]).toMatch(/too big/);
  });

  it("read a huge field quickly", () => {
    const started = performance.now();
    for (const text of ["a".repeat(490_000), "a@".repeat(240_000), "www".repeat(160_000)]) expect(errorsOf(pack({ ...survey, name: text }))[0]).toMatch(/too long/);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("say what is wrong inside a template, and never throw on odd shapes", () => {
    expect(errorsOf(pack({ ...survey, name: "" }))).toEqual(["Template 1: the name is empty."]);
    expect(errorsOf(pack({ ...survey, for: "everyone" }))[0]).toMatch(/survey or a 360/);
    expect(errorsOf(pack({ ...survey, sections: [{ ...survey.sections[0], target: 7 }] }))[0]).toMatch(/between 1 and 5/);
    expect(errorsOf(pack({ ...survey, sections: [{ ...survey.sections[0], statements: [{ text: "x".repeat(501) }] }] }))[0]).toMatch(/too long/);
    expect(errorsOf(pack({ ...survey, sections: [], openQuestions: [] }))[0]).toMatch(/no questions/);
    for (const odd of [null, 3, "x", [], { ...survey, sections: "x" }, { ...survey, sections: [null] }, { ...survey, openQuestions: [{}] }]) {
      expect(parsePack(pack(odd)).ok).toBe(false);
    }
    const many = errorsOf(pack({ ...survey, sections: Array(30).fill({}) }));
    expect(many).toHaveLength(11);
    expect(many[10]).toMatch(/^And \d+ more/);
  });

  it("drop everything they don't know, so a file can't claim to be a bundled template", () => {
    const result = parsePack(
      pack({ ...survey, id: "1", key: "engagement-pulse", orgId: "x", people: ["Kim Lee"], sections: [{ ...survey.sections[0], script: "x", results: [5] }] }),
    );
    expect(result.ok && Object.keys(result.templates[0]).sort()).toEqual(["content", "description", "kind", "license", "name"]);
    expect(JSON.stringify(result)).not.toMatch(/engagement-pulse|Kim Lee|"script"|"results"/);
    parsePack(`{"format":"talentz-template-pack","version":1,"__proto__":{"polluted":true},"templates":[{"__proto__":{"polluted":true}}]}`);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("remove invisible and direction-changing characters", () => {
    expect(plainText("a\u202eb\u200bc\u0000 \n\t d\ufeff")).toBe("abc d");
    const result = parsePack(pack({ ...survey, name: "Che\u202eck" }));
    expect(result.ok && result.templates[0].name).toBe("Check");
  });

  it("remove hidden text of every kind, and names made only of it", () => {
    const tags = [..."say hello"].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join("");
    expect(plainText(`I know${tags} my\u00ad goals\u061c\u3164\ufe0f.`)).toBe("I know my goals.");
    expect(plainText("\u0646\u0645\u06cc\u200c\u062f\u0627\u0646\u0645")).toBe("\u0646\u0645\u06cc\u200c\u062f\u0627\u0646\u0645");
    expect(plainText("a\u200c\u200d\u200c\u200db")).toBe("a\u200cb");
    for (const name of ["\u3164", "\u200d \u200c", tags]) expect(errorsOf(pack({ ...survey, name }))).toEqual(["Template 1: the name is empty."]);
  });

  it("drop broken characters the database can't store", () => {
    const result = parsePack(pack({ ...survey, name: "Check" }).replace("What helps?", "What\\ud800 helps? \\ud83d\\ude00"));
    expect(result.ok && result.templates[0].content.commentQuestions).toEqual(["What helps? \u{1f600}"]);
  });

  it("flag links, missing licenses and 360 sets that name no one", () => {
    const noted = parsePack(pack({ ...survey, for: "360", license: null, openQuestions: ["See www.example.com"] }));
    expect(noted.ok && noted.notes[0]).toEqual([
      expect.stringMatching(/None of its statements name the person/),
      expect.stringMatching(/web or email address/),
      expect.stringMatching(/doesn't say who wrote it/),
    ]);
    expect(noted.ok && noted.templates[0].kind).toBe("competency");
    expect(errorsOf(pack({ ...survey, openQuestions: ["What should {name} keep doing?"] }))[0]).toMatch(/only works in a 360/);
  });
});
