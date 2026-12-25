/** Survey languages, against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, item, organization, surveyTranslation } from "@/db/schema";
import type { Answers } from "@/lib/survey/answers";
import { parsePeople } from "@/lib/invites/parse";
import type { AiClient } from "@/lib/ai/provider";
import { createAssessment, listTemplates } from "./builder";
import { addInvites, issueFirstLinks } from "./invites";
import { createRerun } from "./reruns";
import { addPerson } from "./people";
import { getResults } from "./results";
import { getSurveySections, lookUpLink, submitResponse } from "./survey";
import { addTranslation, draftTranslation, getSurveyLanguages, offeredVersions, removeTranslation, saveTranslation, setSurveyLanguage } from "./translations";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("survey languages (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgId = "";
  let otherOrg = "";
  let id = "";

  beforeAll(async () => {
    [{ id: orgId }] = await db.insert(organization).values({ name: "Language Co" }).returning();
    [{ id: otherOrg }] = await db.insert(organization).values({ name: "Other Co" }).returning();
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    id = (await createAssessment(db, orgId, pulse.id, "Pulso"))!;
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgId, otherOrg].filter(Boolean)));
    await client.end();
  });

  it("starts in English and stays inside the organization", async () => {
    expect(await getSurveyLanguages(db, orgId, id)).toMatchObject({ language: "en", status: "draft" });
    expect(await getSurveyLanguages(db, otherOrg, id)).toBeNull();
    expect(await setSurveyLanguage(db, otherOrg, id, "es")).toBe("not-found");
  });

  it("reaches the survey page, the emails and the next round, and is fixed once open", async () => {
    expect(await setSurveyLanguage(db, orgId, id, "es")).toBe("saved");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    expect(await setSurveyLanguage(db, orgId, id, "fr")).toBe("not-draft");
    await addInvites(db, orgId, id, parsePeople("ana@example.com").people);
    const issued = await issueFirstLinks(db, orgId, id);
    if (!issued.ok) throw new Error("no links");
    expect(issued.language).toBe("es");
    expect(await lookUpLink(db, issued.links[0].token)).toMatchObject({ state: "open", language: "es" });
    const rerun = await createRerun(db, orgId, id);
    if (!rerun.ok) throw new Error("no rerun");
    expect(await getSurveyLanguages(db, orgId, rerun.id)).toMatchObject({ language: "es", status: "draft" });
  });

  /** A draft pulse with a complete Spanish translation (every line gets "ES " in front). */
  async function translated(reviewed: boolean) {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const survey = (await createAssessment(db, orgId, pulse.id, "Pulse"))!;
    expect(await addTranslation(db, orgId, survey, "es")).toBe("ok");
    const [{ rows }] = (await getSurveyLanguages(db, orgId, survey))!.translations;
    const typed = Object.fromEntries(rows.map((r) => [r.key, `ES ${r.text}`]));
    expect(await saveTranslation(db, orgId, survey, "es", typed, reviewed)).toEqual({ ok: true });
    return { survey, typed };
  }
  const versions = async (survey: string, drafts = false) => offeredVersions(db, survey, await getSurveySections(db, survey), { drafts });

  it("keeps another organization out of every step", async () => {
    const { survey, typed } = await translated(false);
    expect(await addTranslation(db, otherOrg, survey, "fr")).toBe("not-found");
    expect(await saveTranslation(db, otherOrg, survey, "es", typed, true)).toEqual({ ok: false, reason: "not-found" });
    expect(await removeTranslation(db, otherOrg, survey, "es")).toBe("not-found");
    expect(await saveTranslation(db, orgId, survey, "fr", typed, true)).toEqual({ ok: false, reason: "not-found" });
  });

  it("offers a language only once a person has reviewed it, and a draft only in the preview", async () => {
    const { survey, typed } = await translated(false);
    expect((await versions(survey)).map((v) => v.language)).toEqual(["en"]);
    expect((await versions(survey, true)).map((v) => [v.language, v.reviewed])).toEqual([["en", true], ["es", false]]);
    await saveTranslation(db, orgId, survey, "es", typed, true);
    const [en, es] = await versions(survey);
    expect(es.title).toBe("ES Pulse");
    expect(es.sections.map((s) => s.items.map((i) => i.id))).toEqual(en.sections.map((s) => s.items.map((i) => i.id)));
    expect(es.sections[0].items[0].text).toBe(`ES ${en.sections[0].items[0].text}`);
    // Saving as a draft takes it off again.
    await saveTranslation(db, orgId, survey, "es", typed, false);
    expect(await versions(survey)).toHaveLength(1);
  });

  it("locks what people can already answer in, and lets a late language be finished", async () => {
    const { survey, typed } = await translated(true);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, survey));
    expect(await saveTranslation(db, orgId, survey, "es", typed, true)).toEqual({ ok: false, reason: "locked" });
    expect(await removeTranslation(db, orgId, survey, "es")).toBe("locked");
    expect(await addTranslation(db, orgId, survey, "fr")).toBe("ok");
    expect(await addTranslation(db, orgId, survey, "en")).toBe("same-language");
    expect(await saveTranslation(db, orgId, survey, "fr", typed, true)).toEqual({ ok: true });
    expect(await versions(survey)).toHaveLength(3);
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, survey));
    expect(await addTranslation(db, orgId, survey, "de")).toBe("locked");
  });

  it("goes with the survey to its next round, still reviewed", async () => {
    const { survey } = await translated(true);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, survey));
    const rerun = await createRerun(db, orgId, survey);
    if (!rerun.ok) throw new Error("no rerun");
    const next = await versions(rerun.id);
    expect(next[1]).toMatchObject({ language: "es", title: "ES Pulse" });
    expect(next[1].sections[0].items[0].text).toMatch(/^ES /);
  });

  it("lets the organization's AI fill empty lines, as a draft nobody can choose", async () => {
    const { survey, typed } = await translated(true);
    const [first, second] = Object.keys(typed);
    // Emptying two lines takes the language off again.
    await saveTranslation(db, orgId, survey, "es", { ...typed, [first]: "", [second]: "" }, false);
    let prompt = "";
    const ai: AiClient = {
      completeJson: async (request) => {
        prompt = request.prompt;
        return JSON.stringify({ lines: [{ id: 1, text: "Uno" }, { id: 2, text: "Dos" }, { id: 3, text: "Tres" }] });
      },
    };
    expect(await draftTranslation(db, otherOrg, survey, "es", ai)).toEqual({ ok: false, reason: "not-found" });
    expect(await draftTranslation(db, orgId, survey, "es")).toEqual({ ok: false, reason: "no-ai" });
    expect(prompt).toBe("");
    expect(await draftTranslation(db, orgId, survey, "es", ai)).toMatchObject({ ok: true, drafted: 2 });
    expect(prompt).not.toContain("[3]");
    expect((await getSurveyLanguages(db, orgId, survey))!.translations[0]).toMatchObject({ ready: false, missing: 0, ai: 2 });
    expect(await versions(survey)).toHaveLength(1);
    expect(await draftTranslation(db, orgId, survey, "es", ai)).toEqual({ ok: false, reason: "nothing-to-do" });
    const broken: AiClient = { completeJson: async () => "sorry" };
    await saveTranslation(db, orgId, survey, "es", { [first]: "" }, false);
    expect(await draftTranslation(db, orgId, survey, "es", broken)).toEqual({ ok: false, reason: "failed" });
  });

  it("never sends the AI a line that names the person a 360 is about", async () => {
    const { survey, typed } = await translated(true);
    const [first, second, third] = Object.keys(typed).filter((k) => k.startsWith("i:"));
    const p = await addPerson(db, orgId, { name: "José Ruiz", email: "jose.ruiz@language.test", jobTitle: "", teamId: null });
    if (!p.ok) throw new Error("person");
    await db.update(assessment).set({ kind: "feedback_360", subjectPersonId: p.id }).where(eq(assessment.id, survey));
    for (const [key, text] of [[first, "Jose listens to the team."], [second, "Ruizs decisions are fair."], [third, "{name} plans ahead."]]) {
      await db.update(item).set({ text }).where(eq(item.id, key.slice(2)));
    }
    let prompt = "";
    const ai: AiClient = {
      completeJson: async (request) => {
        prompt = request.prompt;
        return JSON.stringify({ lines: [{ id: 1, text: "{name} planifica." }] });
      },
    };
    expect(await draftTranslation(db, orgId, survey, "es", ai)).toMatchObject({ ok: true, drafted: 1 });
    expect(prompt).toContain("{name} plans ahead.");
    expect(prompt).not.toMatch(/jose|ruiz/i);
  });

  it("drops a translation into the language the questions are now in", async () => {
    const { survey } = await translated(true);
    await setSurveyLanguage(db, orgId, survey, "es");
    expect(await db.select().from(surveyTranslation).where(eq(surveyTranslation.assessmentId, survey))).toEqual([]);
  });

  it("holds comments back until 5 people wrote in that language, and combines every score", async () => {
    const { survey } = await translated(true);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, survey));
    const people = Array.from({ length: 9 }, (_, n) => `p${n}@example.com`);
    await addInvites(db, orgId, survey, parsePeople(people.join("\n")).people);
    const issued = await issueFirstLinks(db, orgId, survey);
    if (!issued.ok) throw new Error("no links");
    expect(issued.also).toEqual([{ language: "es", title: "ES Pulse" }]);
    const items = (await getSurveySections(db, survey)).flatMap((s) => s.items);
    const send = (token: string, comment: string) =>
      submitResponse(
        db,
        token,
        Object.fromEntries(items.map((i) => [i.id, i.type === "rating" ? { rating: 4 } : { comment }])) as Answers,
      );
    for (const [n, { token }] of issued.links.entries()) {
      if (n < 5) await send(token, "We need more time to plan the work.");
      else await send(token, "Necesitamos más tiempo para el equipo.");
    }
    const results = await getResults(db, orgId, survey);
    if (results.state !== "ready") throw new Error(results.state);
    expect(results.responses).toBe(9);
    expect(results.commentsByLanguage).toBe(true);
    expect(new Set(results.comments.map((c) => c.text))).toEqual(new Set(["We need more time to plan the work."]));
    expect(JSON.stringify(results)).not.toMatch(/Necesitamos|"es"/);

    // Five more answers, one of them in Spanish: now 5 Spanish writers, all at once.
    await addInvites(db, orgId, survey, parsePeople(Array.from({ length: 10 }, (_, n) => `q${n}@example.com`).join("\n")).people);
    const more = await issueFirstLinks(db, orgId, survey);
    if (!more.ok) throw new Error("no links");
    const shown = async () => {
      const r = await getResults(db, orgId, survey);
      if (r.state !== "ready") throw new Error(r.state);
      const count = (word: string) => r.comments.filter((c) => c.text.includes(word)).length;
      return { responses: r.responses, en: count("We need"), es: count("Necesitamos") };
    };
    const questions = items.filter((i) => i.type === "comment").length;
    const batch = (links: { token: string }[]) =>
      Promise.all(links.map(({ token }, n) => (n === 0 ? send(token, "Necesitamos más tiempo para el equipo.") : send(token, "Marketing"))));
    await batch(more.links.slice(0, 5));
    expect(await shown()).toEqual({ responses: 14, en: 5 * questions, es: 5 * questions });
    // One more Spanish writer among five new answers would point to them: held back.
    await batch(more.links.slice(5));
    expect(await shown()).toEqual({ responses: 19, en: 5 * questions, es: 5 * questions });
  });

  it("keeps to the rule when a language is added after results were seen, and never returns whose comments show", async () => {
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const survey = (await createAssessment(db, orgId, pulse.id, "Late Spanish"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, survey));
    await addInvites(db, orgId, survey, parsePeople(Array.from({ length: 11 }, (_, n) => `r${n}@example.com`).join("\n")).people);
    const issued = await issueFirstLinks(db, orgId, survey);
    if (!issued.ok) throw new Error("no links");
    const items = (await getSurveySections(db, survey)).flatMap((s) => s.items);
    const send = (token: string, comment: string) =>
      submitResponse(db, token, Object.fromEntries(items.map((i) => [i.id, i.type === "rating" ? { rating: 4 } : { comment }])) as Answers);
    const texts = async () => {
      const r = await getResults(db, orgId, survey);
      if (r.state !== "ready") throw new Error(r.state);
      expect(Object.keys(r)).not.toEqual(expect.arrayContaining(["commentWriters"]));
      expect(JSON.stringify(r)).not.toMatch(/commentWriters|included/);
      return new Set(r.comments.map((c) => c.text));
    };
    for (const { token } of issued.links.slice(0, 6)) await send(token, "We need more time.");
    expect(await texts()).toEqual(new Set(["We need more time."]));
    await addTranslation(db, orgId, survey, "es");
    const { rows } = (await getSurveyLanguages(db, orgId, survey))!.translations[0];
    await saveTranslation(db, orgId, survey, "es", Object.fromEntries(rows.map((r) => [r.key, "Frase"])), true);
    // One new English writer among five new answers would stand out.
    await send(issued.links[6].token, "My manager listens to us.");
    for (const { token } of issued.links.slice(7)) await send(token, "Falta tiempo");
    expect(await texts()).toEqual(new Set(["We need more time."]));
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, survey));
    expect(await texts()).toEqual(new Set(["We need more time."]));
  });
});
