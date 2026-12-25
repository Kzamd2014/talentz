import { describe, expect, it } from "vitest";
import { builtInGuesses, builtInRewrite, riskyLines, sentences } from "./built-in";
import { checkDraft, CONCERNS, DRAFT_LIMITS, SAMPLE_DRAFT } from "./concerns";

const GOOD = `From March 3, shift swaps move to the new app, because swaps on paper kept getting lost. You told us this in the spring survey.

I decided this with the shift leads. We don't know yet whether it will cover holiday requests.

There is a one-hour training session in your rota, with paid time set aside for it.`;

describe("built-in rehearsal", () => {
  it("finds the lines that lose people in the sample, word for word", () => {
    const lines = riskyLines(SAMPLE_DRAFT);
    expect(lines.map((l) => l.quote.slice(0, 20))).toEqual(["We are excited to ann", "This will streamline", "The transition will ", "All staff are requir", "More details will fo"].map((s) => s.slice(0, 20)));
    for (const l of lines) {
      expect(SAMPLE_DRAFT).toContain(l.quote);
      expect(l.why && l.suggestion && l.concerns.length).toBeTruthy();
    }
  });

  it("says which concerns are unsaid, and is calmer about the ones covered", () => {
    const bad = builtInGuesses(SAMPLE_DRAFT);
    for (const c of CONCERNS) expect(bad.concerns[c].reaction).toMatch(/doesn't/);
    const good = builtInGuesses(GOOD);
    for (const c of CONCERNS) expect(good.concerns[c].reaction).not.toMatch(/doesn't/);
    expect(good.lines).toEqual([]);
    expect(good.rewrite).toBe(GOOD);
  });

  it("rewrites with prompts for missing facts, never made-up ones", () => {
    const rewrite = builtInRewrite(SAMPLE_DRAFT);
    expect(rewrite).toContain("[name] has decided to move all shift scheduling to a new system, from [date].");
    expect(rewrite).toContain("We will share the next update on [date].");
    expect(rewrite).not.toMatch(/excited|due course|effective immediately|seamless|efficiencies/);
    expect(rewrite).toContain("- How you'll get help: [");
  });

  it("doesn't count or repeat prompts still to be filled in", () => {
    const rewrite = builtInRewrite(SAMPLE_DRAFT);
    expect(builtInRewrite(rewrite)).toBe(rewrite);
    expect(builtInGuesses(rewrite).concerns.support.reaction).toMatch(/doesn't/);
  });

  it("splits sentences without breaking decimals or web addresses", () => {
    expect(sentences("We move to version 2.5 on Monday. See intranet.example.com for more!\n\nThanks")).toEqual([
      "We move to version 2.5 on Monday.",
      "See intranet.example.com for more!",
      "Thanks",
    ]);
  });

  it("checks the draft before anything else", () => {
    for (const bad of [undefined, 4, "", "   ", "Too short.", "a".repeat(DRAFT_LIMITS.max + 1)]) expect(checkDraft(bad).ok).toBe(false);
    expect(checkDraft(`  ${SAMPLE_DRAFT}\r\n`)).toEqual({ ok: true, draft: SAMPLE_DRAFT });
  });
});
