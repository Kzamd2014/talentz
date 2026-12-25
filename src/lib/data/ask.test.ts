/**
 * Answers against a real Postgres (skipped without DATABASE_URL; always runs
 * in CI). Every figure must be one getResults already shows.
 */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, invite, item, organization, person, response, stakeholder } from "@/db/schema";
import type { AiRequest } from "@/lib/ai/provider";
import type { Answer } from "@/lib/ask/answer";
import { ask, askCatalog, examplesFor, sourceFor } from "./ask";
import { createMeasure, recordValues } from "./adoption";
import { createAssessment, listTemplates } from "./builder";
import { attachAssessment, createChange } from "./changes";
import { getResults } from "./results";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("ask (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const orgs: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    if (orgs.length) await db.delete(organization).where(inArray(organization.id, orgs));
    await client.end();
  });

  const newOrg = async (over: Partial<typeof organization.$inferInsert> = {}) => {
    const [{ id }] = await db.insert(organization).values({ name: "Ask Co", ...over }).returning();
    orgs.push(id);
    return id;
  };
  async function pulse(orgId: string, name: string, groups: [string | null, number, number][], status: "open" | "draft" = "open") {
    const template = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, template.id, name))!;
    await db.update(assessment).set({ status }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    for (const [tag, count, rating] of groups) {
      if (tag) await db.insert(invite).values({ assessmentId: id, email: `${tag}@example.com`, groupTag: tag, tokenHash: crypto.randomUUID() });
      for (let n = 0; n < count; n++) {
        const [r] = await db.insert(response).values({ assessmentId: id, groupTag: tag, submittedOn: "2026-12-12" }).returning();
        await db.insert(answer).values(
          items.map((i) =>
            i.type === "rating"
              ? { responseId: r.id, itemId: i.id, rating, dontKnow: false, comment: null }
              : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: `SECRETCOMMENT the workload is heavy ${n}` },
          ),
        );
      }
    }
    return id;
  }
  async function answerTo(orgId: string, question: string): Promise<Answer> {
    const r = await ask(db, orgId, question);
    if (!r.ok) throw new Error(r.error);
    return r.answer;
  }
  const parts = (a: Answer) => {
    if (a.state !== "answered") throw new Error(a.message);
    return a.parts;
  };

  describe("with one survey", () => {
    let org = "";
    let id = "";
    beforeAll(async () => {
      if (!hasDb) return;
      org = await newOrg();
      id = await pulse(org, "Spring pulse", [["Kitchen", 6, 2], ["Office", 7, 4], ["Garage", 5, 3]]);
    });

    it("ranks groups with the results page's own figures and links to them", async () => {
      const [part] = parts(await answerTo(org, "Which groups score lowest, and why?"));
      const results = await getResults(db, org, id);
      if (results.state !== "ready") throw new Error("locked");
      const shown = new Map(results.groups.flatMap((g) => (g.shown ? [[g.name, g.scores.overall.mean!.toFixed(2)]] : [])));
      expect(part.table?.rows.map((r) => [r[0], r[1]])).toEqual([["Kitchen", shown.get("Kitchen")], ["Garage", shown.get("Garage")], ["Office", shown.get("Office")]]);
      expect(part.sentences.join(" ")).toContain("Kitchen is lowest, at 2.00");
      expect(part.link.href).toBe(`/dashboard/assessments/${id}/results#groups-heading`);
      expect(part.notes.join(" ")).toContain("not why");
    });

    it("counts comment themes and never returns a comment", async () => {
      const answered = await answerTo(org, "What are the comments about?");
      expect(parts(answered)[0].table?.rows[0][0]).toBe("Workload and time");
      expect(JSON.stringify(answered)).not.toContain("SECRETCOMMENT");
    });

    it("doesn't give statement scores by group", async () => {
      const [part] = parts(await answerTo(org, "What are the lowest statements for Kitchen?"));
      expect(part.notes.join(" ")).toContain("doesn't show them by group");
      const results = await getResults(db, org, id);
      if (results.state !== "ready") throw new Error("locked");
      expect(part.table!.rows.every((r) => r[2] === results.scores.overall.mean!.toFixed(2))).toBe(true);
    });

    it("never answers for another organization", async () => {
      const other = await newOrg();
      const answered = await answerTo(other, "Which groups score lowest?");
      expect(answered.state).toBe("refused");
      expect(JSON.stringify(await ask(db, other, "How is the Spring pulse?"))).not.toMatch(/\d\.\d\d/);
    });
  });

  it("shows no figures under the floor", async () => {
    const org = await newOrg();
    await pulse(org, "Tiny pulse", [["Kitchen", 4, 2]]);
    for (const q of ["Which groups score lowest?", "How is Kitchen doing?", "What are the lowest statements?", "What are the comments about?", "How are we doing?", "Which survey is lowest?"]) {
      const answered = await answerTo(org, q);
      expect(answered.state, q).toBe("refused");
      expect(JSON.stringify(answered), q).not.toMatch(/\d\.\d\d|workload/i);
    }
    // The count is on the locked results page too.
    expect(parts(await answerTo(org, "How many people answered?"))[0].table?.rows).toEqual([["Tiny pulse", "Latest", "4", "Show at 5"]]);
  });

  it("names a withheld group without a figure for it, or for the group that would give it away", async () => {
    const org = await newOrg();
    await pulse(org, "Pulse", [["Kitchen", 6, 2], ["Office", 2, 5]]);
    for (const q of ["Which groups score lowest?", "How is Office doing?", "How is Kitchen doing?", "Compare Kitchen and Office"]) {
      const [part] = parts(await answerTo(org, q));
      expect(part.table, q).toBeUndefined();
      expect(part.notes.join(" "), q).toMatch(/protect anonymity/i);
      expect(part.sentences.join(" "), q).not.toMatch(/(Kitchen|Office)[^.]*\d\.\d\d/);
    }
  });

  it("gives one message for a hidden group and an invited one where nobody answered", async () => {
    const org = await newOrg();
    await pulse(org, "Pulse", [["Kitchen", 8, 2], ["Office", 2, 5], ["Garage", 0, 0]]);
    const about = async (g: string) => JSON.stringify(parts(await answerTo(org, `How is ${g} doing?`))).replaceAll(g, "x");
    expect(await about("Garage")).toBe(await about("Office"));
  });

  it("answers at exactly 5, leaves out statements under 5 ratings, and movement for a group hidden in one round", async () => {
    const org = await newOrg();
    const change = await createChange(db, org, { name: "New rota", description: null, startDate: "2026-10-10", goLiveDate: null });
    const first = await pulse(org, "Rota baseline", [["Kitchen", 2, 2], ["Office", 6, 3]]);
    const second = await pulse(org, "Rota check", [["Kitchen", 5, 4]]);
    await attachAssessment(db, org, change, first, "Baseline");
    await attachAssessment(db, org, change, second, "Mid-point");
    const [lowest] = await db.select().from(item).where(and(eq(item.assessmentId, second), eq(item.type, "rating")));
    const [r] = await db.select().from(response).where(eq(response.assessmentId, second));
    await db.update(answer).set({ rating: null, dontKnow: true }).where(and(eq(answer.itemId, lowest.id), eq(answer.responseId, r.id)));

    const [statements] = parts(await answerTo(org, "What are the highest statements in the rota?"));
    expect(statements.basis).toContain("5 responses");
    expect(statements.table!.rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(statements)).not.toContain(lowest.text);

    const [moved] = parts(await answerTo(org, "How did Kitchen move in the rota?"));
    expect(moved.sentences).toEqual(["Kitchen can't be compared between these rounds, because it isn't shown in both."]);
    expect(moved.table).toBeUndefined();
  });

  it("leaves groups that are only on access codes out of the catalog", async () => {
    const org = await newOrg();
    const id = await pulse(org, "Pulse", [["Kitchen", 6, 2]]);
    await db.insert(invite).values({ assessmentId: id, kind: "code", email: "", groupTag: "Garage", tokenHash: crypto.randomUUID() });
    expect((await askCatalog(db, org)).groups).toEqual(["Kitchen"]);
  });

  it("reads only the surveys an answer needs, since reading an open one counts as showing it", async () => {
    const org = await newOrg();
    const spring = await pulse(org, "Spring pulse", [["Kitchen", 6, 2]]);
    const autumn = await pulse(org, "Autumn pulse", [["Kitchen", 6, 4]]);
    const draft = await pulse(org, "Winter pulse", [["Kitchen", 6, 1]], "draft");
    await answerTo(org, "How is the Spring pulse?");
    const read = async (id: string) => (await db.select({ frozen: assessment.frozenResults }).from(assessment).where(and(eq(assessment.id, id))))[0].frozen !== null;
    expect(await read(spring)).toBe(true);
    expect(await read(autumn)).toBe(false);
    await ask(db, org, "Who said the workload is heavy?");
    await answerTo(org, "Which areas are lowest?");
    expect(await read(autumn)).toBe(true);
    expect(await read(draft)).toBe(false);
  });

  it("follows a change's rounds, withholds movement from a locked one, and reports adoption", async () => {
    const org = await newOrg();
    const change = await createChange(db, org, { name: "New rota", description: null, startDate: "2026-10-10", goLiveDate: null });
    const first = await pulse(org, "Rota baseline", [["Kitchen", 6, 2]]);
    await attachAssessment(db, org, change, first, "Baseline");
    expect(parts(await answerTo(org, "What moved in the rota?"))[0].sentences[0]).toContain("only one round");

    const second = await pulse(org, "Rota check", [["Kitchen", 6, 4]]);
    await attachAssessment(db, org, change, second, "Mid-point");
    const moved = parts(await answerTo(org, "Has the rota improved?"))[0];
    expect(moved.sentences[0]).toBe("The overall score rose from 2.00 to 4.00 (+2.00) since the Baseline round.");

    const third = await pulse(org, "Rota last look", [["Kitchen", 2, 1]]);
    await attachAssessment(db, org, change, third, "Final");
    const latest = parts(await answerTo(org, "How ready are we for the rota?"))[0];
    expect(latest.basis).toBe("Mid-point round, 6 responses");
    expect(latest.notes[0]).toContain("Final is newer");

    const measure = (await createMeasure(db, org, change, { name: "Shifts in the app", unit: "%", target: 80 }))!;
    await recordValues(db, org, change, measure, [{ recordedOn: "2026-11-01", value: 10 }, { recordedOn: "2026-12-01", value: 45 }]);
    expect(parts(await answerTo(org, "How is adoption going?"))[0].sentences[0]).toBe("Shifts in the app: 45% on Dec 1, 2026, from 10% on Nov 1, 2026. The target is 80%.");
  });

  it("keeps to the survey or change it was asked from, unless the question names another", async () => {
    const org = await newOrg();
    const change = await createChange(db, org, { name: "New rota", description: null, startDate: "2026-10-10", goLiveDate: null });
    const first = await pulse(org, "Rota baseline", [["Kitchen", 6, 2]]);
    const second = await pulse(org, "Rota check", [["Kitchen", 6, 4]]);
    await attachAssessment(db, org, change, first, "Baseline");
    await attachAssessment(db, org, change, second, "Mid-point");
    const autumn = await pulse(org, "Autumn pulse", [["Kitchen", 6, 3]]);
    const from = async (about: string, q: string) => {
      const r = await ask(db, org, q, { about });
      if (!r.ok) throw new Error(r.error);
      return parts(r.answer).map((p) => [p.title, p.basis]);
    };
    expect(await from(change, "Which areas are lowest?")).toEqual([["New rota", "Mid-point round, 6 responses"]]);
    expect(await from(first, "Which areas are lowest?")).toEqual([["New rota", "Baseline round, 6 responses"]]);
    expect(await from(first, "What moved since the round before?")).toEqual([["New rota", "Mid-point round, 6 responses"]]);
    expect(await from(change, "Which areas are lowest in the Autumn pulse?")).toEqual([["Autumn pulse", "6 responses"]]);

    // Another organization's id, or nonsense, is ignored.
    const other = await newOrg();
    expect(sourceFor(await askCatalog(db, other), autumn)).toBeNull();
    for (const id of [undefined, ["x"], "x"]) expect(sourceFor(await askCatalog(db, org), id)).toBeNull();
    expect(examplesFor(await askCatalog(db, org), sourceFor(await askCatalog(db, org), change))).toContain("What moved since the first round?");
  });

  it("keeps the 5-answer floor and withheld groups when asked from a survey, and treats another organization's id as nonsense", async () => {
    const org = await newOrg();
    const small = await pulse(org, "Small pulse", [["Kitchen", 4, 2]]);
    const mixed = await pulse(org, "Mixed pulse", [["Kitchen", 6, 2], ["Office", 4, 5]]);
    const from = async (about: string, q: string) => JSON.stringify(await ask(db, org, q, { about }));
    for (const q of ["Which areas are lowest?", "Which statements are lowest?", "Which groups score lowest?"]) {
      expect(await from(small, q)).toContain("Not enough people have answered yet");
      expect(await from(small, q)).not.toMatch(/\d\.\d\d/);
    }
    expect(await from(mixed, "Which groups score lowest?")).toContain("No group has scores that can be shown here.");
    const other = await newOrg();
    await pulse(other, "Theirs", [["Kitchen", 6, 2]]);
    expect(await ask(db, other, "Which areas are lowest?", { about: mixed })).toEqual(await ask(db, other, "Which areas are lowest?", { about: "nonsense" }));
  });

  it("never says whether a name is on the people list in pseudonymous mode", async () => {
    const plain = await newOrg();
    await pulse(plain, "Pulse", [["Kitchen", 6, 2]]);
    await db.insert(person).values({ orgId: plain, name: "Quillon Zebedee", email: "q@example.com", code: "P-0001" });
    expect(await answerTo(plain, "how is quillon doing?")).toMatchObject({ state: "refused", reason: "unknown-name" });
    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, plain));
    const known = await ask(db, plain, "how is quillon doing?");
    const unknown = await ask(db, plain, "how is zorblax doing?");
    expect(JSON.stringify(known).replaceAll("quillon", "x")).toBe(JSON.stringify(unknown).replaceAll("zorblax", "x"));
  });

  it("keeps stakeholder names out of the catalog, and only suggests what can be answered", async () => {
    const org = await newOrg();
    expect(examplesFor(await askCatalog(db, org))).toEqual([]);
    const change = await createChange(db, org, { name: "New rota", description: null, startDate: "2026-10-10", goLiveDate: null });
    await db.insert(stakeholder).values({ orgId: org, changeId: change, name: "Quillon Zebedee", group: "Warehouse", influence: 3, support: 3, code: "S-0001" });
    const catalog = await askCatalog(db, org);
    expect(catalog.groups).toEqual(["Warehouse"]);
    expect(JSON.stringify(catalog)).not.toContain("Quillon");
    expect(examplesFor(catalog)).toEqual(["Which groups have several changes at once?", "How is adoption going?"]);
  });

  describe("with an AI provider", () => {
    const reply = { topic: "groups", order: "low", sources: [], groups: [], areas: [], sinceStart: false, byGap: false, changesOnly: false };
    const stub = (make: () => string) => {
      const completeJson = vi.fn(async (request: AiRequest) => (void request, make()));
      return { client: { completeJson }, completeJson };
    };

    it("asks it only when the rules fall short, never sends a figure or comment, and answers with Talentz's own numbers", async () => {
      const org = await newOrg();
      await pulse(org, "Pulse", [["Kitchen", 6, 2], ["Office", 7, 4]]);
      await db.insert(person).values({ orgId: org, name: "Quillon Zebedee", email: "q@example.com", code: "P-0002" });
      const ai = stub(() => JSON.stringify({ ...reply, topic: "groups" }));

      // Read by the rules, or refused for privacy: the AI hears nothing.
      for (const q of ["Which groups score lowest?", "Who said the workload is heavy?", "How is Quillon doing?", "how is quillon doing?"]) await ask(db, org, q, ai);
      expect(ai.completeJson).not.toHaveBeenCalled();

      const asked = await ask(db, org, "which bunch is most frazzled", ai);
      expect(asked).toMatchObject({ ok: true, readBy: "ai", unused: ["bunch", "frazzled"] });
      expect(JSON.stringify(asked)).toContain("Kitchen is lowest, at 2.00");
      const { prompt, system } = ai.completeJson.mock.calls[0][0];
      expect(prompt).toContain("Kitchen");
      expect(prompt + system).not.toMatch(/\d\.\d|SECRETCOMMENT|workload is heavy|Quillon|responses?:/i);
    });

    it("isn't used in pseudonymous mode, and falls back when it fails", async () => {
      const org = await newOrg({ pseudonymous: true });
      await pulse(org, "Pulse", [["Kitchen", 6, 2]]);
      await db.insert(person).values({ orgId: org, name: "Quillon Zebedee", email: "q@example.com", code: "P-0003" });
      const broken = stub(() => "sorry");
      expect(await ask(db, org, "how is quillon coping?", broken)).toMatchObject({ readBy: "rules" });
      expect(broken.completeJson).not.toHaveBeenCalled();

      await db.update(organization).set({ pseudonymous: false }).where(eq(organization.id, org));
      expect(await ask(db, org, "are we frazzled overall", broken)).toMatchObject({ readBy: "rules", unused: ["frazzled"], notice: expect.stringContaining("couldn't help"), answer: { state: "answered" } });
    });

    it("refuses a name known only from a stakeholder map, and keeps the floor and withheld groups", async () => {
      const org = await newOrg();
      await pulse(org, "Pulse", [["Kitchen", 6, 2], ["Office", 4, 5]]);
      const change = await createChange(db, org, { name: "New rota", description: null, startDate: "2026-10-10", goLiveDate: null });
      await db.insert(stakeholder).values({ orgId: org, changeId: change, name: "José García", group: null, influence: 3, support: 3, code: "S-0009" });
      const ai = stub(() => JSON.stringify({ ...reply, groups: [1, 2] }));
      expect(await ask(db, org, "how is garcia coping?", ai)).toMatchObject({ answer: { state: "refused", reason: "unknown-name" } });
      expect(ai.completeJson).not.toHaveBeenCalled();

      const asked = await ask(db, org, "which bunch is most frazzled", ai);
      expect(ai.completeJson).toHaveBeenCalledOnce();
      if (!asked.ok || asked.answer.state !== "answered") throw new Error("not answered");
      expect(asked.answer.parts[0].table).toBeUndefined();
      expect(asked.answer.parts[0].sentences.join(" ")).not.toMatch(/(Kitchen|Office)[^.]*\d\.\d\d/);
    });
  });

  it("asks for a question, and not an essay", async () => {
    const org = await newOrg();
    for (const bad of ["", "   ", undefined, 7, "a".repeat(301)]) expect((await ask(db, org, bad)).ok).toBe(false);
  });
});
