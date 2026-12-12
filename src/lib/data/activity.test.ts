/**
 * The activity record against a real Postgres (skipped without
 * DATABASE_URL; always runs in CI).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/db";
import { activity, answer, invite, item, organization, response, user } from "@/db/schema";
import { ACTIVITY_LIMIT, listActivity, recordActivity } from "./activity";
import { createAssessment, listTemplates } from "./builder";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("activity record (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const orgIds: string[] = [];
  const userIds: string[] = [];

  async function newOrg(name: string) {
    const [org] = await db.insert(organization).values({ name }).returning();
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name: "", email: `${id}@activity.test`, organizationId: org.id, organizationRole: "owner" });
    orgIds.push(org.id);
    userIds.push(id);
    return { orgId: org.id, userId: id, email: `${id}@activity.test` };
  }

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, orgIds));
    await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  it("lists who did what, newest first, for the organization only", async () => {
    const a = await newOrg("Activity A");
    const b = await newOrg("Activity B");
    const pulse = (await listTemplates(db, a.orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, a.orgId, pulse.id, "Spring pulse"))!;

    await recordActivity(db, a, "assessment_created", { assessmentId: id });
    await recordActivity(db, a, "assessment_closed", { assessmentId: id });
    await recordActivity(db, a, "colleague_invited", { colleagueEmail: "sam@org-a.test" });
    await recordActivity(db, a, "ai_settings_changed");
    // Another organization's assessment id never reveals its name.
    await recordActivity(db, b, "assessment_closed", { assessmentId: id });

    const list = await listActivity(db, a.orgId);
    expect(list.map((e) => [e.who, e.action, e.subject])).toEqual([
      [a.email, "ai_settings_changed", null],
      [a.email, "colleague_invited", "sam@org-a.test"],
      [a.email, "assessment_closed", "Spring pulse"],
      [a.email, "assessment_created", "Spring pulse"],
    ]);
    expect(await listActivity(db, b.orgId)).toEqual([expect.objectContaining({ action: "assessment_closed", subject: null })]);
  });

  it("never mentions a respondent, a survey invite email or an answer", async () => {
    const a = await newOrg("Activity C");
    const pulse = (await listTemplates(db, a.orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, a.orgId, pulse.id, "Autumn pulse"))!;
    await db.insert(invite).values({ assessmentId: id, email: "priya.shah@respondent.test", groupTag: "Ops", tokenHash: crypto.randomUUID() });
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    const [r] = await db.insert(response).values({ assessmentId: id, groupTag: "Ops", submittedOn: "2026-12-12" }).returning();
    await db.insert(answer).values(
      items.map((i) => (i.type === "rating" ? { responseId: r.id, itemId: i.id, rating: 2 } : { responseId: r.id, itemId: i.id, comment: "Secret comment" })),
    );
    for (const action of ["assessment_created", "assessment_opened", "invitations_sent", "reminders_sent", "assessment_closed", "assessment_reopened", "assessment_rerun"] as const) {
      await recordActivity(db, a, action, { assessmentId: id });
    }
    const json = JSON.stringify(await listActivity(db, a.orgId));
    for (const leak of ["priya", "respondent.test", "Ops", "Secret", r.id]) expect(json).not.toContain(leak);
  });

  it("keeps the last 100, and a failure to record never stops the action", async () => {
    const a = await newOrg("Activity D");
    await db.insert(activity).values(
      Array.from({ length: ACTIVITY_LIMIT + 5 }, () => ({ organizationId: a.orgId, userId: a.userId, actorEmail: a.email, action: "ai_settings_changed" as const })),
    );
    expect(await listActivity(db, a.orgId)).toHaveLength(ACTIVITY_LIMIT);
    expect(await listActivity(db, a.orgId, 1000)).toHaveLength(ACTIVITY_LIMIT);

    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { insert: () => ({ values: async () => Promise.reject(new Error("db down")) }) } as unknown as Db;
    await expect(recordActivity(broken, a, "ai_settings_changed")).resolves.toBeUndefined();
  });
});
