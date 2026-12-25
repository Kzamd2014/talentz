/** Survey languages, against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { assessment, organization } from "@/db/schema";
import { parsePeople } from "@/lib/invites/parse";
import { createAssessment, listTemplates } from "./builder";
import { addInvites, issueFirstLinks } from "./invites";
import { createRerun } from "./reruns";
import { lookUpLink } from "./survey";
import { getSurveyLanguages, setSurveyLanguage } from "./survey-languages";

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
});
