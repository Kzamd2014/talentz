/**
 * A manager's read-only view of changes, against a real Postgres (skipped
 * without DATABASE_URL; always runs in CI). Readiness follows the team floor
 * and subtraction rules; no stakeholder data, counts or comments reach it.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { adoptionMeasure, adoptionValue, answer, assessment, change, changePlan, item, managerTeam, organization, response, stakeholder, team, user, planActionProgress } from "@/db/schema";
import { sealText } from "@/lib/ai/crypto";
import { createAssessment, listTemplates } from "./builder";
import { managerEntry } from "./calendar";
import { getTeamChange, listTeamChanges, mentionsStakeholder, ownedBy, openManagerActions, setManagerActionStatus } from "./team-changes";

const hasDb = Boolean(process.env.DATABASE_URL);

describe("matching owners and stakeholder mentions", () => {
  it("matches an owner by whole name or email, also in a list", () => {
    expect(ownedBy("Sam Lee", "Sam Lee", "sam@x.test")).toBe(true);
    expect(ownedBy("ana ruiz and SAM LEE", "Sam Lee", "sam@x.test")).toBe(true);
    expect(ownedBy("Ops / sam@x.test", "Sam Lee", "sam@x.test")).toBe(true);
    expect(ownedBy("Sam Leeds", "Sam Lee", "sam@x.test")).toBe(false);
    expect(ownedBy(undefined, "Sam Lee", "sam@x.test")).toBe(false);
  });

  it("finds a stakeholder by any part of their name or their code", () => {
    const map = [{ name: "Morgan Hale", code: "S-0142" }];
    expect(mentionsStakeholder("Coffee with morgan", map)).toBe(true);
    expect(mentionsStakeholder("Ask Hale's team", map)).toBe(true);
    expect(mentionsStakeholder("Follow up on s-0142", map)).toBe(true);
    expect(mentionsStakeholder("Brief the ward leads", map)).toBe(false);
    // Names are often typed without their accents, or with them when the map has none.
    const jose = [{ name: "José García", code: "S-0144" }];
    for (const text of ["Win over Garcia", "Jose first", "Meet josé", "Meet Jose\u0301"]) expect(mentionsStakeholder(text, jose), text).toBe(true);
    expect(mentionsStakeholder("Meet Zoë", [{ name: "Zoe Hale", code: "S-0145" }])).toBe(true);
    // Small words in a role aren't a name.
    expect(mentionsStakeholder("Brief the ward leads", [{ name: "Head of the region", code: "S-0143" }])).toBe(false);
  });
});

describe.skipIf(!hasDb)("manager change view (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  const run = crypto.randomUUID().slice(0, 8);
  let orgA = "";
  let orgB = "";
  const userIds: string[] = [];

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Changes A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Changes B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    if (userIds.length) await db.delete(user).where(inArray(user.id, userIds));
    await client.end();
  });

  async function newManager(orgId: string, name: string, teams: { name: string; tags: string[] }[]) {
    const id = crypto.randomUUID();
    await db.insert(user).values({ id, name, email: `m-${id.slice(0, 8)}-${run}@changes.test`, organizationId: orgId, organizationRole: "manager" });
    userIds.push(id);
    for (const t of teams) {
      const [row] = await db.insert(team).values({ orgId, name: t.name, groupTags: t.tags }).returning();
      await db.insert(managerTeam).values({ userId: id, teamId: row.id });
    }
    return id;
  }

  async function round(orgId: string, changeId: string, label: string, groups: [string | null, number, number][], status: "closed" | "open" = "closed") {
    const tpl = (await listTemplates(db, orgId)).find((t) => t.name.includes("Engagement"))!;
    const id = (await createAssessment(db, orgId, tpl.id, `Readiness ${label}`))!;
    await db.update(assessment).set({ status, changeId, roundLabel: label }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    for (const [tag, n, rating] of groups) {
      for (let k = 0; k < n; k++) {
        const [r] = await db.insert(response).values({ assessmentId: id, groupTag: tag, submittedOn: "2026-12-12" }).returning();
        await db.insert(answer).values(
          items.map((i) =>
            i.type === "rating"
              ? { responseId: r.id, itemId: i.id, rating, dontKnow: false, comment: null }
              : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: `Secret remark ${tag}` },
          ),
        );
      }
    }
    return id;
  }

  async function newChange(orgId: string, name: string) {
    const [c] = await db.insert(change).values({ orgId, name, startDate: "2027-01-10" }).returning();
    return c.id;
  }

  it("shows team readiness with the floor, adoption, and only the manager's own actions, never stakeholder data", async () => {
    const changeId = await newChange(orgA, "New rota");
    const m = await newManager(orgA, "Riley Park", [
      { name: "Wards", tags: ["wards"] },
      { name: "Clinic", tags: ["clinic"] },
    ]);
    const r1 = await round(orgA, changeId, "Baseline", [["Wards", 6, 2], ["Clinic", 3, 1], [null, 10, 3]]);
    const r2 = await round(orgA, changeId, "Pulse 2", [["Wards", 5, 4], ["Clinic", 3, 1], [null, 10, 3]]);
    await round(orgA, changeId, "Pulse 3", [["Wards", 9, 5], [null, 10, 3]], "open");
    await db.insert(stakeholder).values({ orgId: orgA, changeId, name: "Morgan Hale", group: "Wards", notes: "Private note", influence: 5, support: 1, action: "Coffee chat", actionOwner: "Riley Park", code: `S-${run}` });
    await db.insert(changePlan).values({
      changeId,
      generatedBy: "template",
      content: {
        items: [
          { stage: "prepare", title: "Brief the ward leads", detail: "Before rota goes live", owner: "Riley Park", due: "Week 1" },
          { stage: "launch", title: "Win support from a key sponsor", owner: "Riley Park", stakeholder: true },
          { stage: "launch", title: "Check in with Morgan Hale", owner: "Riley Park" },
          { stage: "launch", title: "Coffee with Morgan", owner: "Riley Park" },
          { stage: "sustain", title: `Follow up on S-${run}`, owner: "Riley Park" },
          { stage: "sustain", title: "Share rota tips", owner: "Riley Parks" },
          { stage: "sustain", title: "Send weekly update", owner: "Someone else" },
        ],
      },
    });
    const [measure] = await db.insert(adoptionMeasure).values({ orgId: orgA, changeId, name: "Shifts on the new rota", unit: "%", target: 90 }).returning();
    await db.insert(adoptionValue).values([
      { measureId: measure.id, recordedOn: "2027-02-01", value: 40 },
      { measureId: measure.id, recordedOn: "2027-03-01", value: 75 },
    ]);

    expect((await listTeamChanges(db, orgA, m)).map((c) => c.id)).toContain(changeId);
    const view = await getTeamChange(db, orgA, m, changeId);
    if (!view) throw new Error("no view");
    // They can open it, so they can add its go-live date to their calendar.
    await db.update(change).set({ goLiveDate: "2027-03-01" }).where(eq(change.id, changeId));
    expect(await managerEntry(db, orgA, m, "go-live", changeId)).toMatchObject({ on: "2027-03-01" });

    const [clinic, wards] = view.teams;
    expect(view).not.toHaveProperty("description");
    expect(clinic.rounds.map((r) => r.state)).toEqual(["not-enough", "not-enough"]);
    expect(clinic.steps.map((s) => s.state)).toEqual(["withheld"]);
    expect(wards.rounds.map((r) => [r.label, r.state === "ready" ? r.overall : null])).toEqual([
      ["Baseline", 2],
      ["Pulse 2", 4],
    ]);
    expect(wards.steps[0]).toMatchObject({ from: r1, to: r2, state: "ready", overall: { change: 2 } });
    expect(view.adoption).toEqual([
      { name: "Shifts on the new rota", unit: "%", target: 90, values: [{ date: "2027-02-01", value: 40 }, { date: "2027-03-01", value: 75 }] },
    ]);
    expect(view.actions).toEqual([{ id: expect.any(String), stage: "prepare", title: "Brief the ward leads", detail: "Before rota goes live", due: "Week 1", status: "not_started", doneOn: null }]);

    // They set the status of their own action, and of no other: not one about a stakeholder, someone else's, or from outside.
    const mine = view.actions[0].id;
    // The id gives away nothing about the plan's other actions.
    expect(mine).toMatch(/^[\w-]{40,}$/);
    const sealed = (id: string) => sealText(`plan-action:${changeId}:${id}`);
    for (const other of ["a0", ...["a1", "a2", "a3", "a4", "a5", "a6", "a99"].map(sealed)]) expect(await setManagerActionStatus(db, orgA, m, changeId, other, "done"), other).toBe(false);
    expect(await setManagerActionStatus(db, orgB, m, changeId, mine, "done")).toBe(false);
    const stranger = await newManager(orgA, "Riley Park", [{ name: "Night porters", tags: ["porters"] }]);
    expect(await setManagerActionStatus(db, orgA, stranger, changeId, mine, "done")).toBe(false);
    expect(await db.select().from(planActionProgress).innerJoin(changePlan, eq(changePlan.id, planActionProgress.changePlanId)).where(eq(changePlan.changeId, changeId))).toEqual([]);
    const listed = [{ id: changeId, name: "New rota" }];
    expect((await openManagerActions(db, orgA, m, listed)).map((a) => [a.title, a.change.name])).toEqual([["Brief the ward leads", "New rota"]]);
    expect(await setManagerActionStatus(db, orgA, m, changeId, mine, "done")).toBe(true);
    expect((await getTeamChange(db, orgA, m, changeId))!.actions[0].status).toBe("done");
    expect(await openManagerActions(db, orgA, m, listed)).toEqual([]);
    // Off the team, they can no longer update it.
    await db.delete(managerTeam).where(eq(managerTeam.userId, m));
    expect(await setManagerActionStatus(db, orgA, m, changeId, mine, "in_progress")).toBe(false);

    // Without the sealed action ids: they are random letters, which can spell "S-" by chance.
    const json = JSON.stringify(view, (key, value) => (key === "actions" ? value.map((a: object) => ({ ...a, id: "" })) : value));
    for (const leak of ["Morgan", "Hale", "Private note", "Coffee chat", "key sponsor", "Someone else", "Secret", "responses", "Pulse 3", "S-"]) {
      expect(json, leak).not.toContain(leak);
    }
  });

  it("withholds a team in a round when the rest of the organization would be 1 to 4 people, and the change across it", async () => {
    const changeId = await newChange(orgA, "Shift swap");
    const m = await newManager(orgA, "Jo Chen", [{ name: "Theatre", tags: ["theatre 1", "theatre 2"] }]);
    await newManager(orgA, "Kai Moss", [{ name: "Recovery", tags: ["recovery 1", "recovery 2"] }]);
    // Round one: Theatre 5, Recovery 6, 3 others. Showing both would leave 3, so the smaller team (Theatre) is withheld.
    await round(orgA, changeId, "One", [["Theatre 1", 3, 4], ["Theatre 2", 2, 4], ["Recovery 1", 3, 2], ["Recovery 2", 3, 2], [null, 3, 3]]);
    // Round two: Theatre 5 and 10 others: shown.
    await round(orgA, changeId, "Two", [["Theatre 1", 3, 5], ["Theatre 2", 2, 5], [null, 10, 3]]);
    const view = await getTeamChange(db, orgA, m, changeId);
    if (!view) throw new Error("no view");
    expect(view.teams[0].rounds.map((r) => r.state)).toEqual(["not-enough", "ready"]);
    expect(view.teams[0].steps.map((s) => s.state)).toEqual(["withheld"]);
  });

  it("shows nothing for a change with no finished round showing the manager's teams, or from another organization", async () => {
    const changeId = await newChange(orgA, "Quiet change");
    await round(orgA, changeId, "Only round", [["Desk", 4, 4], [null, 10, 3]]);
    const m = await newManager(orgA, "Sam Ortiz", [{ name: "Desk", tags: ["desk"] }]);
    expect(await getTeamChange(db, orgA, m, changeId)).toBeNull();
    expect((await listTeamChanges(db, orgA, m)).map((c) => c.id)).not.toContain(changeId);
    await db.update(change).set({ goLiveDate: "2027-03-01" }).where(eq(change.id, changeId));
    expect(await managerEntry(db, orgA, m, "go-live", changeId)).toBeNull();

    const none = await newManager(orgA, "No Teams", []);
    expect(await listTeamChanges(db, orgA, none)).toEqual([]);

    const other = await newManager(orgB, "Other Org", [{ name: "Wards", tags: ["wards"] }]);
    const shown = (await db.select({ id: change.id }).from(change).where(eq(change.orgId, orgA))).map((c) => c.id);
    for (const id of shown) expect(await getTeamChange(db, orgB, other, id)).toBeNull();
  });
});
