import { describe, expect, it, vi } from "vitest";
import { CONCERNS } from "@/lib/rehearsal/concerns";
import { hideNames } from "./names";
import type { AiClient } from "./provider";
import { rehearseWithAi } from "./rehearse";

const DRAFT = "Priya Shah has decided to move the rota.\n\nIt will be painless, says Sam. Write to priya.shah@example.com or 555 010 7788.";
const concerns = CONCERNS.map((id) => ({ id, reaction: `They may doubt ${id}.`, questions: ["Why now?"] }));
const client = (answer: unknown) => {
  const completeJson = vi.fn<AiClient["completeJson"]>(async () => JSON.stringify(answer));
  return { completeJson };
};

describe("hideNames", () => {
  it("hides names, emails and phone numbers, and puts them back", () => {
    const { text, restore } = hideNames(DRAFT, ["Priya Shah", "Sam Lee", "Sales director"]);
    for (const secret of ["Priya", "Shah", "Sam", "555", "@"]) expect(text).not.toContain(secret);
    expect(restore(text)).toBe(DRAFT);
    expect(restore("Ask PERSON_99")).toBe("Ask [name]");
  });

  it("copes with short, hyphenated, accented and oddly typed names", () => {
    const names = ["Bo Li", "Jo Park", "priya shah", "Jose\u0301 Diaz", "Anne-Marie Cole"];
    const { text } = hideNames("Ask Bo  Li or Jo. PRIYA SHAH, Priya and priya shah agree, as do Jos\u00e9, Marie and COLE.", names);
    expect(text).toMatch(/^Ask PERSON_\d or PERSON_\d\. PERSON_\d, PERSON_\d and PERSON_\d agree, as do PERSON_\d, PERSON_\d and PERSON_\d\.$/);
  });

  it("hides names typed without accents, with curly apostrophes or from a list in capitals", () => {
    const names = ["Mary O'Brien", "José García", "ANA RUIZ", "Siobhán D’Arcy", "Anne-Marie Cole"];
    const draft = "Mary O’Brien and O’Brien, Jose Garcia and Garcia, Ana and Ruiz, Siobhan D'Arcy and mary obrien, Anne‑Marie. Write to josé@example.com.";
    const { text, restore } = hideNames(draft, names);
    for (const secret of ["Mary", "Brien", "brien", "Jose", "Garcia", "Ana", "Ruiz", "Siobhan", "Arcy", "Anne", "Marie", "example"]) expect(text).not.toContain(secret);
    expect(restore(text)).toBe(draft);
    expect(hideNames("Café plans: ana lysis, D day.", names).text).toBe("Café plans: ana lysis, D day.");
  });

  it("leaves job titles and lower-case words alone", () => {
    expect(hideNames("The Sales director will mark the date.", ["Sales director", "Mark Hill"]).text).toBe("The Sales director will mark the date.");
  });
});

describe("rehearseWithAi", () => {
  it("sends only the draft with names hidden, and keeps only real lines", async () => {
    const ai = client({
      concerns,
      lines: [
        { quote: "PERSON_3 has decided to move the rota.", why: "No reason given.", concerns: ["why", "nonsense"], suggestion: "Say why." },
        { quote: "You will all be fired.", why: "Made up.", concerns: ["why"], suggestion: "" },
      ],
      rewrite: "Hello,\n\n\n\nPERSON_3 is moving the rota on [date].",
    });
    const out = await rehearseWithAi(ai, DRAFT, ["Priya Shah", "Sam Lee"]);
    const sent = ai.completeJson.mock.calls[0][0];
    for (const secret of ["Priya", "Shah", "Sam", "555"]) expect(sent.prompt + sent.system).not.toContain(secret);
    expect(out.lines).toEqual([{ quote: "Priya Shah has decided to move the rota.", why: "No reason given.", concerns: ["why"], suggestion: "Say why." }]);
    expect(out.rewrite).toBe("Hello,\n\nPriya Shah is moving the rota on [date].");
    expect(out.concerns.capacity.questions).toEqual(["Why now?"]);
  });

  it("refuses answers with a concern or the rewrite missing", async () => {
    await expect(rehearseWithAi(client({ concerns: concerns.slice(1), lines: [], rewrite: "Hi" }), DRAFT, [])).rejects.toThrow();
    await expect(rehearseWithAi(client({ concerns, lines: [], rewrite: " " }), DRAFT, [])).rejects.toThrow();
    await expect(rehearseWithAi(client([]), DRAFT, [])).rejects.toThrow();
  });
});
