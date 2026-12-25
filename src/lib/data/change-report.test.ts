/**
 * The change report against a real Postgres (skipped without DATABASE_URL;
 * always runs in CI): the floor holds everywhere, and the stakeholder map is
 * left out unless turned on.
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { allText } from "@/test/unzip";
import { answer, assessment, item, organization, response, template } from "@/db/schema";
import { createMeasure, recordValues } from "./adoption";
import { createAssessment } from "./builder";
import { createImpact } from "./change-impacts";
import { getChangePlan, saveChangePlan } from "./change-plan";
import { getChangeReport, setReportShowsMap } from "./change-report";
import { getChangeDeck } from "./slides";
import { attachAssessment, createChange } from "./changes";
import { READINESS_TEMPLATE_KEY } from "./readiness";
import { createStakeholder } from "./stakeholders";

const hasDb = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDb)("change report (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";

  beforeAll(async () => {
    [{ id: orgA }] = await db.insert(organization).values({ name: "Report A" }).returning();
    [{ id: orgB }] = await db.insert(organization).values({ name: "Report B" }).returning();
  });

  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  async function round(changeId: string, label: string, count: number) {
    const [readiness] = await db.select().from(template).where(eq(template.key, READINESS_TEMPLATE_KEY));
    const id = (await createAssessment(db, orgA, readiness.id, `Rota readiness ${label}`))!;
    await attachAssessment(db, orgA, changeId, id, label);
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, id));
    const items = await db.select().from(item).where(eq(item.assessmentId, id));
    for (let n = 0; n < count; n++) {
      const [r] = await db.insert(response).values({ assessmentId: id, groupTag: n % 2 ? "Sales" : "Ops", submittedOn: "2026-12-12" }).returning();
      await db.insert(answer).values(
        items.map((i) =>
          i.type === "rating"
            ? { responseId: r.id, itemId: i.id, rating: 3, dontKnow: false, comment: null }
            : { responseId: r.id, itemId: i.id, rating: null, dontKnow: false, comment: "Worried about weekend cover." },
        ),
      );
    }
  }

  it("shows readiness only for rounds that pass the floor, never by group or with comments", async () => {
    const changeId = await createChange(db, orgA, { name: "New rota", description: null, startDate: "2027-01-10", goLiveDate: "2027-03-01" });
    await round(changeId, "Baseline", 5);
    await round(changeId, "Mid-point", 4);
    const report = (await getChangeReport(db, orgA, changeId))!;
    expect(report.rounds.map((r) => [r.label, r.state])).toEqual([
      ["Baseline", "ready"],
      ["Mid-point", "locked"],
    ]);
    expect(report.rounds[1]).not.toHaveProperty("overall");
    expect(report.steps).toEqual([expect.objectContaining({ state: "withheld" })]);
    expect(report.latest).toMatchObject({ round: "Baseline", responses: 5 });
    const text = JSON.stringify(report);
    for (const hidden of ["Sales", "Ops", "Worried about weekend cover", "heatmap"]) expect(text).not.toContain(hidden);

    // The slides say no more than the report, and only to its own organization.
    const slides = allText((await getChangeDeck(db, orgA, "Report A", changeId))!.file);
    expect(slides).toContain("Under 5 responses");
    expect(slides).toContain("5 people answered");
    for (const hidden of ["Sales", "Ops", "Worried about weekend cover"]) expect(slides).not.toContain(hidden);
    expect(await getChangeDeck(db, orgB, "Report B", changeId)).toBeNull();
  });

  it("shows who is affected and how much, without the notes on each group", async () => {
    const changeId = await createChange(db, orgA, { name: "New till", description: null, startDate: "2027-01-10", goLiveDate: null });
    await createImpact(db, orgA, changeId, { group: "Finance", people: null, sizes: { goals: 1 }, before: null, after: null });
    await createImpact(db, orgA, changeId, { group: "Store staff", people: 40, sizes: { tools: 3, tasks: 3, skills: 2 }, before: "Paper float sheets.", after: "The till counts." });
    const report = (await getChangeReport(db, orgA, changeId))!;
    expect(report.affected).toEqual([
      { group: "Store staff", people: 40, size: 3, most: ["Daily tasks", "Tools and systems"] },
      { group: "Finance", people: null, size: 1, most: ["Goals"] },
    ]);
    const slides = allText((await getChangeDeck(db, orgA, "Report A", changeId))!.file);
    expect(slides).toContain("Store staff");
    for (const hidden of ["Paper float sheets", "The till counts"]) expect(JSON.stringify(report) + slides).not.toContain(hidden);
    expect(await getChangeReport(db, orgB, changeId)).toBeNull();
  });

  it("leaves out a group that names someone on the map while the map is left out", async () => {
    const changeId = await createChange(db, orgA, { name: "New roles", description: null, startDate: "2027-01-10", goLiveDate: null });
    await createStakeholder(db, orgA, changeId, { name: "Morgan Hale", group: null, notes: null, influence: 5, support: 1, action: null, actionOwner: null });
    await createImpact(db, orgA, changeId, { group: "morgan hale's team", people: 9, sizes: { team: 3 }, before: null, after: null });
    await createImpact(db, orgA, changeId, { group: "Finance", people: null, sizes: { goals: 1 }, before: null, after: null });
    const seen = async () => (await getChangeReport(db, orgA, changeId))!;
    expect(await seen()).toMatchObject({ affected: [{ group: "Finance" }], affectedLeftOut: 1 });
    expect(allText((await getChangeDeck(db, orgA, "Report A", changeId))!.file).toLowerCase()).not.toContain("morgan");
    await setReportShowsMap(db, orgA, changeId, true);
    expect(await seen()).toMatchObject({ affected: [{ group: "morgan hale's team" }, { group: "Finance" }], affectedLeftOut: 0 });
  });

  it("leaves the stakeholder map out unless turned on, and then only names and positions", async () => {
    const changeId = await createChange(db, orgA, { name: "New desk system", description: null, startDate: "2027-01-10", goLiveDate: null });
    await createStakeholder(db, orgA, changeId, {
      name: "Priya Shah",
      group: "Finance",
      notes: "Private: unhappy about targets",
      influence: 5,
      support: 1,
      action: "Lunch with Priya",
      actionOwner: "Kim",
    });
    const measure = (await createMeasure(db, orgA, changeId, { name: "Desks booked", unit: "%", target: 80 }))!;
    await recordValues(db, orgA, changeId, measure, [{ recordedOn: "2027-01-31", value: 30 }]);
    await saveChangePlan(db, orgA, changeId, { items: [{ stage: "launch", title: "Go-live huddles", owner: "Kim" }] });

    let report = (await getChangeReport(db, orgA, changeId))!;
    expect(report.showsMap).toBe(false);
    expect(report.stakeholders).toBeNull();
    expect(JSON.stringify(report)).not.toContain("Priya");
    expect(allText((await getChangeDeck(db, orgA, "Report A", changeId))!.file)).not.toContain("Priya");
    expect(report.latest).toBeNull();
    expect(report.adoption).toEqual([{ name: "Desks booked", unit: "%", target: 80, values: [{ date: "2027-01-31", value: 30 }] }]);
    expect(report.plan?.content.items).toMatchObject([{ stage: "launch", title: "Go-live huddles", owner: "Kim" }]);

    expect(await setReportShowsMap(db, orgB, changeId, true)).toBe(false);
    expect((await getChangeReport(db, orgA, changeId))!.stakeholders).toBeNull();
    expect(await setReportShowsMap(db, orgA, changeId, true)).toBe(true);
    report = (await getChangeReport(db, orgA, changeId))!;
    expect(report.stakeholders).toEqual([{ name: "Priya Shah", influence: 5, support: 1, focus: true }]);
    for (const hidden of ["unhappy", "Finance", "Lunch"]) expect(JSON.stringify(report)).not.toContain(hidden);

    // A drafted plan names the stakeholder; the report follows the map setting for those actions.
    const drafted = (await getChangePlan(db, orgA, changeId, { draft: true }))!;
    expect(drafted.plan.items.find((i) => i.stakeholder)?.title).toBe("Win support from Priya Shah");
    const done = { items: drafted.plan.items.map((i) => ({ ...i, status: "done" })) };
    expect(await saveChangePlan(db, orgA, changeId, done)).toEqual({ ok: true });
    const secret = drafted.plan.items.find((i) => i.stakeholder)!.id!;
    report = (await getChangeReport(db, orgA, changeId))!;
    expect(report.plan?.content.items).toContainEqual({ stage: "prepare", title: "Win support from Priya Shah" });
    // The status of an action about a person stays private, map or no map.
    expect(report.plan?.progress).not.toHaveProperty(secret);
    expect(Object.keys(report.plan!.progress)).toHaveLength(drafted.plan.items.length - 1);
    expect(report.plan?.leftOut).toBe(0);
    for (const hidden of ["Lunch", "Kim", "Finance", "unhappy"]) expect(JSON.stringify(report.plan)).not.toContain(hidden);

    expect(await setReportShowsMap(db, orgA, changeId, false)).toBe(true);
    report = (await getChangeReport(db, orgA, changeId))!;
    expect(report.plan?.leftOut).toBe(1);
    expect(report.plan?.progress).not.toHaveProperty(secret);

    // An untagged action that names someone on the map (typed by hand, or saved before tagging) is left out too.
    await saveChangePlan(db, orgA, changeId, { items: [{ stage: "launch", title: "Coffee with priya shah" }, { stage: "launch", title: "Huddles" }] });
    report = (await getChangeReport(db, orgA, changeId))!;
    expect(report.plan?.content.items.map((i) => i.title)).toEqual(["Huddles"]);
    expect(report.plan?.leftOut).toBe(1);
    for (const hidden of ["Priya", "Lunch", "Kim", "Finance", "unhappy"]) expect(JSON.stringify(report)).not.toContain(hidden);
    expect((await getChangeReport(db, orgA, changeId))!.stakeholders).toBeNull();
    expect(await getChangeReport(db, orgB, changeId)).toBeNull();
  });
});
