import { describe, expect, it, vi } from "vitest";
import type { Source } from "@/lib/i18n/translation";
import type { AiClient } from "./provider";
import { LINES_PER_REQUEST, translateWithAi } from "./translate";

const lines: Source[] = [
  { key: "title", kind: "title", text: "Pulse" },
  { key: "i:1", kind: "statement", text: "I have the\ntools I need." },
];
const client = (...answers: unknown[]) => {
  const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify(answers.length > 1 ? answers.shift() : answers[0]));
  return { completeJson };
};

describe("translateWithAi", () => {
  it("sends each line numbered and matches the answers back", async () => {
    const ai = client({ lines: [{ id: 2, text: " Tengo las  herramientas. " }, { id: 1, text: "Pulso" }] });
    expect(await translateWithAi(ai, lines, "en", "es")).toEqual(new Map([["i:1", "Tengo las herramientas."], ["title", "Pulso"]]));
    const { system, prompt } = ai.completeJson.mock.calls[0][0];
    expect(system).toContain("from English into Spanish");
    expect(prompt).toContain("[2] (statement) I have the tools I need.");
  });

  it("ignores lines it wasn't asked for, empty ones and ones that are too long", async () => {
    const ai = client({ lines: [{ id: 1, text: "Pulso" }, { id: 2, text: " " }, { id: 9, text: "x" }, { id: "2", text: "x" }, { id: 2, text: "x".repeat(801) }] });
    expect([...(await translateWithAi(ai, lines, "en", "es")).keys()]).toEqual(["title"]);
  });

  it("leaves out a line that lost the place for a person's name", async () => {
    const named: Source[] = [{ key: "i:1", kind: "statement", text: "{name} listens." }, { key: "i:2", kind: "statement", text: "{name} asks." }];
    const ai = client({ lines: [{ id: 1, text: "{name} escucha." }, { id: 2, text: "Pregunta." }] });
    expect([...(await translateWithAi(ai, named, "en", "es")).keys()]).toEqual(["i:1"]);
  });

  it("fails when nothing is usable", async () => {
    await expect(translateWithAi(client({ nope: 1 }), lines, "en", "es")).rejects.toThrow("no usable lines");
  });

  it("splits a long survey into several requests", async () => {
    const many = Array.from({ length: LINES_PER_REQUEST + 1 }, (_, n): Source => ({ key: `i:${n}`, kind: "statement", text: `S${n}` }));
    const ai = client({ lines: [{ id: 1, text: "Uno" }] });
    expect((await translateWithAi(ai, many, "en", "es")).size).toBe(2);
    expect(ai.completeJson).toHaveBeenCalledTimes(2);
  });
});
