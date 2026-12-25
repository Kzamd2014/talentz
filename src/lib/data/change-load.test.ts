/** Change load against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { loadSampleOverlap } from "@/db/sample-overlap";
import { assessment, change, invite, organization, response, team } from "@/db/schema";
import { getChangeLoad } from "./change-load";
import { createImpact } from "./change-impacts";
import { createChange } from "./changes";
import { createStakeholder } from "./stakeholders";

const hasDb = Boolean(process.env.DATABASE_URL);
const now = new Date("2027-01-10T12:00:00Z");
const details = { description: null, startDate: "2026-12-01", goLiveDate: "2027-02-01" };
const person = { notes: null, influence: 3, support: 3, action: null, actionOwner: null };

describe.skipIf(!hasDb)("change load (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let orgC = "";

  beforeAll(async () => {
    [{ id: orgA }, { id: orgB }, { id: orgC }] = await db
      .insert(organization)
      .values([{ name: "Load A" }, { name: "Load B" }, { name: "Load C" }])
      .returning({ id: organization.id });
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB, orgC].filter(Boolean)));
    await client.end();
  });

  it("joins map groups, invite tags and teams, and leaves out names, responses, access codes, 360s and other organizations", async () => {
    const first = await createChange(db, orgA, { ...details, name: "First" });
    const second = await createChange(db, orgA, { ...details, name: "Second" });
    const theirs = await createChange(db, orgB, { ...details, name: "Theirs" });
    await db.insert(team).values({ orgId: orgA, name: "Field Sales", groupTags: ["Sales"] });
    await createStakeholder(db, orgA, first, { ...person, name: "Quillon Zebedee", group: "sales" });
    await createStakeholder(db, orgA, first, { ...person, name: "Wilhelmina Yarrow", group: null });
    await createStakeholder(db, orgB, theirs, { ...person, name: "Someone", group: "Their group" });
    const [survey, feedback] = await db
      .insert(assessment)
      .values([
        { orgId: orgA, name: "Pulse", changeId: second },
        { orgId: orgA, name: "360", kind: "feedback_360", changeId: second },
      ])
      .returning({ id: assessment.id });
    await db.insert(invite).values([
      { assessmentId: survey.id, email: "a@load.test", groupTag: "Sales", tokenHash: randomUUID() },
      { assessmentId: survey.id, kind: "code", email: "", groupTag: "Night shift", used: true, tokenHash: randomUUID() },
      { assessmentId: feedback.id, email: "b@load.test", groupTag: "Direct reports", tokenHash: randomUUID() },
    ]);
    await db.insert(response).values({ assessmentId: survey.id, groupTag: "Only in answers", submittedOn: "2027-01-05" });

    const view = await getChangeLoad(db, orgA, now);
    expect(view.changes).toBe(2);
    expect(view.groups.map((g) => g.name)).toEqual(["Field Sales"]);
    expect(view.groups[0].busiest?.changes.map((c) => c.name)).toEqual(["First", "Second"]);
    expect(view.bunches[0].sharedGroups).toEqual(["Field Sales"]);
    expect(JSON.stringify(view)).not.toMatch(/Quillon|Wilhelmina|Theirs|Their group|Direct reports|Night shift|Only in answers/);
  });

  it("uses sizes recorded for a team's tags, at the biggest, and only from the same change", async () => {
    const [first] = await db.select({ id: change.id }).from(change).where(and(eq(change.orgId, orgA), eq(change.name, "First")));
    const none = { people: null, before: null, after: null };
    await createImpact(db, orgA, first.id, { ...none, group: "sales", sizes: { tasks: 1 } });
    await createImpact(db, orgA, first.id, { ...none, group: "Field Sales", sizes: { tasks: 2, pay: 1 } });
    const view = await getChangeLoad(db, orgA, now);
    expect(view.groups).toHaveLength(1);
    expect(view.groups[0].busiest).toMatchObject({ changes: [{ name: "First", size: 2 }, { name: "Second", size: null }], load: { size: 2, partial: true } });
    expect(view.withoutSize).toMatchObject([{ name: "Second", groups: ["Field Sales"] }]);
  });

  it("the sample changes always overlap, whatever the date", async () => {
    const later = new Date("2031-06-15T12:00:00Z");
    await loadSampleOverlap(db, orgC, later);
    const view = await getChangeLoad(db, orgC, later);
    expect(view.groups[0]).toMatchObject({ name: "Operations", busiest: { from: "2031-06-15", load: { size: 5, partial: false } } });
    expect(view.bunches).toHaveLength(1);
  });
});
