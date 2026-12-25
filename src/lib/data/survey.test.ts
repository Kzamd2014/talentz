/**
 * Answering a survey through a private link, against a real Postgres
 * (skipped without DATABASE_URL; always runs in CI).
 */
import { getPrivacySettings, savePrivacySettings } from "./privacy";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, draftAnswer, invite, organization, response } from "@/db/schema";
import { parsePeople } from "@/lib/invites/parse";
import type { Answers } from "@/lib/survey/answers";
import { createAssessment, listTemplates } from "./builder";
import { addInvites, issueFirstLinks } from "./invites";
import { getDraftAnswers, getSurveySections, lookUpLink, saveProgress, submitResponse } from "./survey";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("answering a survey (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgId = "";
  let assessmentId = "";
  let tokens: Record<string, string> = {};

  beforeAll(async () => {
    [{ id: orgId }] = await db.insert(organization).values({ name: "Survey Co" }).returning();
    const pulse = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    assessmentId = (await createAssessment(db, orgId, pulse.id, "Survey test"))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, assessmentId));
    await addInvites(db, orgId, assessmentId, parsePeople("one@example.com, Sales\ntwo@example.com\nthree@example.com").people);
    const issued = await issueFirstLinks(db, orgId, assessmentId);
    if (!issued.ok) throw new Error("links not issued");
    tokens = Object.fromEntries(issued.links.map((l) => [l.email.split("@")[0], l.token]));
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgId].filter(Boolean)));
    await client.end();
  });

  async function fullAnswers(): Promise<Answers> {
    const sections = await getSurveySections(db, assessmentId);
    const all: Answers = {};
    sections.flatMap((s) => s.items).forEach((i, n) => {
      all[i.id] = i.type === "rating" ? (n % 3 === 0 && i.allowDontKnow ? { dontKnow: true } : { rating: (n % 5) + 1 }) : { comment: "More time to plan." };
    });
    return all;
  }

  async function inviteId(name: string) {
    const link = await lookUpLink(db, tokens[name]);
    if (link.state !== "open") throw new Error(`link for ${name} is ${link.state}`);
    return link.inviteId;
  }

  it("gives the survey page the organization's privacy contact and policy link, and nothing else about it", async () => {
    expect(await lookUpLink(db, tokens.three)).toMatchObject({ state: "open", orgName: "Survey Co", aiOn: false, privacy: { contact: null, policyUrl: null } });
    await savePrivacySettings(db, orgId, { contact: "privacy@survey.test", policyUrl: "https://survey.test/privacy" });
    expect(await lookUpLink(db, tokens.three)).toMatchObject({ privacy: { contact: "privacy@survey.test", policyUrl: "https://survey.test/privacy" } });
    expect(await getPrivacySettings(db, orgId)).toEqual({ contact: "privacy@survey.test", policyUrl: "https://survey.test/privacy" });
    // Another organization's settings are untouched, and an unknown one has none.
    const [other] = await db.insert(organization).values({ name: "Other Co" }).returning();
    expect(await getPrivacySettings(db, other.id)).toEqual({ contact: null, policyUrl: null });
    await db.delete(organization).where(eq(organization.id, other.id));
    expect(await getPrivacySettings(db, crypto.randomUUID())).toEqual({ contact: null, policyUrl: null });
    expect(await savePrivacySettings(db, crypto.randomUUID(), { contact: "x", policyUrl: null })).toBe(false);
  });

  it("groups questions by theme, with open questions last", async () => {
    const sections = await getSurveySections(db, assessmentId);
    expect(sections.length).toBeGreaterThan(1);
    expect(sections.at(-1)!.name).toBeNull();
    expect(sections.at(-1)!.items.every((i) => i.type === "comment")).toBe(true);
    expect(sections.slice(0, -1).every((s) => s.items.every((i) => i.type === "rating"))).toBe(true);
  });

  it("saves progress and restores it from the same link", async () => {
    const [first, second] = (await getSurveySections(db, assessmentId))[0].items;
    expect(await saveProgress(db, tokens.one, { [first.id]: { rating: 4 }, [second.id]: { rating: 9 } })).toBe("saved");
    const id = await inviteId("one");
    expect(await getDraftAnswers(db, id)).toEqual({ [first.id]: { rating: 4, dontKnow: false, comment: null } });

    // Saving again replaces what was there.
    expect(await saveProgress(db, tokens.one, { [second.id]: { rating: 2 } })).toBe("saved");
    expect(Object.keys(await getDraftAnswers(db, id))).toEqual([second.id]);
  });

  it("refuses to submit until every statement is answered", async () => {
    const all = await fullAnswers();
    const firstRating = Object.keys(all).find((k) => all[k].rating)!;
    const partial = { ...all };
    delete partial[firstRating];
    const result = await submitResponse(db, tokens.two, partial);
    expect(result).toEqual({ ok: false, reason: "missing", missing: [firstRating] });
    expect((await lookUpLink(db, tokens.two)).state).toBe("open");
  });

  it("stores a response with no link to the invite or email, then refuses a second submit", async () => {
    const id = await inviteId("one");
    const all = await fullAnswers();
    const before = await db.select({ id: response.id }).from(response).where(eq(response.assessmentId, assessmentId));
    expect(await submitResponse(db, tokens.one, all, new Date("2026-12-12T15:30:00Z"))).toEqual({ ok: true });

    const rows = await db.select().from(response).where(eq(response.assessmentId, assessmentId));
    expect(rows).toHaveLength(before.length + 1);
    const created = rows.find((r) => !before.some((b) => b.id === r.id))!;
    // Only the assessment, the group and the date: nothing that points to a person.
    expect(Object.keys(created).sort()).toEqual(["assessmentId", "groupTag", "id", "submittedOn"]);
    expect(created).toMatchObject({ groupTag: "Sales", submittedOn: "2026-12-12" });
    expect(JSON.stringify(created)).not.toContain(id);
    expect(JSON.stringify(created)).not.toContain("one@example.com");

    const stored = await db.select().from(answer).where(eq(answer.responseId, created.id));
    expect(Object.keys(stored[0]).sort()).toEqual(["choice", "comment", "dontKnow", "id", "itemId", "rating", "responseId"]);
    expect(stored.length).toBe(Object.keys(all).length);

    // Saved progress is gone and the link is used.
    expect(await db.select().from(draftAnswer).where(eq(draftAnswer.inviteId, id))).toEqual([]);
    expect((await lookUpLink(db, tokens.one)).state).toBe("used");

    // A second submit, or more saving, is refused.
    expect(await submitResponse(db, tokens.one, all)).toEqual({ ok: false, reason: "used" });
    expect(await saveProgress(db, tokens.one, all)).toBe("used");
    expect(await db.select().from(response).where(eq(response.assessmentId, assessmentId))).toHaveLength(rows.length);
  });

  it("accepts only one of two submits sent at the same moment", async () => {
    const all = await fullAnswers();
    const results = await Promise.all([submitResponse(db, tokens.three, all), submitResponse(db, tokens.three, all)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "used" }]);
  });

  it("refuses bad links and closed surveys", async () => {
    const all = await fullAnswers();
    expect(await submitResponse(db, "x".repeat(43), all)).toEqual({ ok: false, reason: "invalid" });
    expect(await submitResponse(db, "short", all)).toEqual({ ok: false, reason: "invalid" });
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, assessmentId));
    expect(await submitResponse(db, tokens.two, all)).toEqual({ ok: false, reason: "closed" });
    expect(await saveProgress(db, tokens.two, all)).toBe("closed");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, assessmentId));
    const [{ used }] = await db.select({ used: invite.used }).from(invite).where(eq(invite.id, await inviteId("two")));
    expect(used).toBe(false);
  });
});
