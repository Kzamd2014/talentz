/** Inviting from the people list, and the sample survey, against a real Postgres (skipped without DATABASE_URL). */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { sampleAssessmentName, sampleRespondents } from "@/db/sample-data";
import { assessment, invite, organization } from "@/db/schema";
import { syncBundledTemplates } from "@/templates/sync";
import { changeAssessmentStatus, getAssessment, listAssessments } from "./assessments";
import { createAssessment } from "./builder";
import { groupForTeam, inviteChoices, peopleToInvite } from "./invite-people";
import { issueReminderLinks } from "./invites";
import { addPerson, createTeam } from "./people";
import { cleanUpOrganization } from "./retention";
import { getResults } from "./results";
import { addSampleSurvey, removeSampleSurvey } from "./sample-survey";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("groupForTeam", () => {
  const t = (id: string, name: string, groupTags: string[] = []) => ({ id, name, groupTags });

  it("uses the team's first survey group, or else its name", () => {
    expect(groupForTeam(t("1", "Ops", ["Warehouse", "Night"]), [])).toBe("Warehouse");
    expect(groupForTeam(t("1", "Ops"), [t("1", "Ops")])).toBe("Ops");
  });

  it("gives no group when the name belongs to another team, whose manager would see the answers", () => {
    expect(groupForTeam(t("1", "Sales"), [t("1", "Sales"), t("2", "Field", ["sales"])])).toBeNull();
  });
});

describe.skipIf(!hasDb)("inviting from the people list and the sample survey (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    await syncBundledTemplates(db);
    [{ id: orgA }] = await db.insert(organization).values({ name: "List A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "List B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("offers teams with people and copies only addresses and groups, never in pseudonymous mode", async () => {
    expect(await inviteChoices(db, orgA)).toBeNull();
    const ops = await createTeam(db, orgA, { name: "Ops", groupTags: ["Warehouse"] });
    await createTeam(db, orgA, { name: "Empty", groupTags: [] });
    const teamId = ops.ok ? ops.id : "";
    await addPerson(db, orgA, { name: "Kim", email: "kim@example.com", jobTitle: null, teamId });
    await addPerson(db, orgA, { name: "Lee", email: "lee@example.com", jobTitle: null, teamId: null });

    expect(await inviteChoices(db, orgA)).toEqual({ total: 2, teams: [{ id: teamId, name: "Ops", people: 1 }] });
    expect(await peopleToInvite(db, orgA, null, true)).toEqual([
      { email: "kim@example.com", group: "Warehouse", line: 1 },
      { email: "lee@example.com", group: null, line: 2 },
    ]);
    expect(await peopleToInvite(db, orgA, teamId, false)).toEqual([{ email: "kim@example.com", group: null, line: 1 }]);
    expect(await peopleToInvite(db, orgB, teamId, true)).toEqual([]);

    await db.update(organization).set({ pseudonymous: true }).where(eq(organization.id, orgA));
    expect(await inviteChoices(db, orgA)).toBeNull();
    expect(await peopleToInvite(db, orgA, null, true)).toEqual([]);
  });

  it("adds one closed sample with results, and removes it", async () => {
    const id = (await addSampleSurvey(db, orgB))!;
    expect(await addSampleSurvey(db, orgB)).toBe(id);
    expect((await listAssessments(db, orgB)).map((a) => [a.name, a.status])).toEqual([[sampleAssessmentName, "closed"]]);
    expect((await getResults(db, orgB, id))?.state).toBe("ready");
    expect(await removeSampleSurvey(db, orgA)).toBe(false);
    expect(await removeSampleSurvey(db, orgB)).toBe(true);
    expect(await listAssessments(db, orgB)).toEqual([]);
  });

  it("never removes or closes a real survey with the sample's name, whatever its invites look like", async () => {
    const id = (await addSampleSurvey(db, orgB))!;
    // A rerun keeps the name. Nine access codes, or nine addresses the retention cleanup emptied, look much like the sample.
    const real = (await createAssessment(db, orgB, null, sampleAssessmentName))!;
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, real));
    await db.insert(invite).values(sampleRespondents.map((_, i) => ({ assessmentId: real, kind: "code" as const, email: "", tokenHash: `real-${real}-${i}` })));
    expect(await removeSampleSurvey(db, orgB)).toBe(true);
    expect((await listAssessments(db, orgB)).map((a) => [a.id, a.status])).toEqual([[real, "open"]]);
    expect(id).not.toBe(real);
    expect(await addSampleSurvey(db, orgB)).toBeNull();
    expect(await removeSampleSurvey(db, orgB)).toBe(false);
    await db.delete(assessment).where(eq(assessment.id, real));
  });

  it("can still be removed after the retention cleanup has run, but not after real people are added", async () => {
    const id = (await addSampleSurvey(db, orgB))!;
    await db.insert(invite).values({ assessmentId: id, email: "someone@acme.test", tokenHash: `real-${id}` });
    expect(await removeSampleSurvey(db, orgB)).toBe(false);
    await db.delete(invite).where(eq(invite.email, "someone@acme.test"));
    await cleanUpOrganization(db, orgB, new Date(Date.now() + 400 * 86_400_000));
    expect((await getAssessment(db, orgB, id))?.invitesDeletedAt).toBeTruthy();
    expect(await removeSampleSurvey(db, orgB)).toBe(true);
  });

  it("has nobody to remind if someone reopens it", async () => {
    const id = (await addSampleSurvey(db, orgB))!;
    expect(await changeAssessmentStatus(db, orgB, id, "reopen")).toBe("ok");
    expect(await issueReminderLinks(db, orgB, id)).toMatchObject({ ok: true, links: [] });
  });
});
