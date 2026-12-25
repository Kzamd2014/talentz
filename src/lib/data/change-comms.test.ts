/** Messages and training against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { answer, assessment, change, changeComm, competency, item, organization, response, template } from "@/db/schema";
import type { CommInput } from "@/lib/comms/validate";
import { createAssessment } from "./builder";
import { practitionerEntry } from "./calendar";
import { addSuggestedComms, createComm, deleteComm, getComm, getCommById, getCommsView, saveCommBody, setCommDone, updateComm } from "./change-comms";
import { createImpact } from "./change-impacts";
import { attachAssessment, createChange } from "./changes";
import { READINESS_TEMPLATE_KEY } from "./readiness";

const hasDb = Boolean(process.env.DATABASE_URL);
const now = new Date("2027-01-04T12:00:00Z");
const comm: CommInput = { kind: "message", audience: "Everyone", title: "Hello", sender: null, channel: null, onDate: null, body: null };

describe.skipIf(!hasDb)("messages and training (database)", () => {
  const { db, client } = hasDb ? createDb() : ({} as ReturnType<typeof createDb>);
  let orgA = "";
  let orgB = "";
  let changeId = "";

  beforeAll(async () => {
    [{ id: orgA }, { id: orgB }] = await db.insert(organization).values([{ name: "Comms A" }, { name: "Comms B" }]).returning({ id: organization.id });
    changeId = await createChange(db, orgA, { name: "New rota", description: null, startDate: "2026-12-01", goLiveDate: "2027-03-01" });
    await createImpact(db, orgA, changeId, { group: "Warehouse", people: 40, sizes: { tools: 3 }, before: null, after: null });
  });
  afterAll(async () => {
    if (!hasDb) return;
    await db.delete(organization).where(inArray(organization.id, [orgA, orgB].filter(Boolean)));
    await client.end();
  });

  it("adds each suggestion once, even when asked twice at the same time", async () => {
    const before = (await getCommsView(db, orgA, changeId, now))!;
    expect(before).toMatchObject({ comms: [], uncovered: [{ group: "Warehouse", needs: ["message", "training"] }], suggested: 6 });
    const results = await Promise.all([1, 2].map(() => addSuggestedComms(db, orgA, changeId, now)));
    expect(results.map((r) => r.added).sort()).toEqual([0, 6]);
    const after = (await getCommsView(db, orgA, changeId, now))!;
    expect(after).toMatchObject({ uncovered: [], suggested: 0 });
    const dates = after.comms.map((c) => c.onDate!);
    expect(dates).toEqual([...dates].sort());
  });

  it("puts undated items last, and marks and edits them", async () => {
    expect(await createComm(db, orgA, changeId, comm)).toBe("saved");
    const last = (await getCommsView(db, orgA, changeId, now))!.comms.at(-1)!;
    expect(last.title).toBe("Hello");
    await setCommDone(db, orgA, changeId, last.id, true, now);
    expect((await getComm(db, orgA, changeId, last.id))?.doneOn).toBe("2027-01-04");
    // Editing the details keeps it done.
    await updateComm(db, orgA, changeId, last.id, { ...comm, title: "Hello again", onDate: "2027-01-20" });
    await saveCommBody(db, orgA, changeId, last.id, "New text");
    expect(await getComm(db, orgA, changeId, last.id)).toMatchObject({ title: "Hello again", body: "New text", doneOn: "2027-01-04" });
    // Done items need no calendar entry.
    expect(await practitionerEntry(db, orgA, "comms", last.id, "UTC")).toBeNull();
    await setCommDone(db, orgA, changeId, last.id, false, now);
    expect(await practitionerEntry(db, orgA, "comms", last.id, "UTC")).toMatchObject({ on: "2027-01-20", title: "Message: Hello again" });
  });

  it("uses the lowest area only from 5 responses, and never one group's", async () => {
    const other = await createChange(db, orgA, { name: "Survey", description: null, startDate: "2026-12-01", goLiveDate: "2027-03-01" });
    const [readiness] = await db.select().from(template).where(eq(template.key, READINESS_TEMPLATE_KEY));
    const survey = (await createAssessment(db, orgA, readiness.id, "Readiness"))!;
    await attachAssessment(db, orgA, other, survey, "Baseline");
    await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, survey));
    const statements = await db
      .select({ id: item.id, area: competency.name })
      .from(item)
      .innerJoin(competency, eq(competency.id, item.competencyId))
      .where(and(eq(item.assessmentId, survey), eq(item.type, "rating")));
    const respond = async (times: number, groupTag: string, lowArea: string) => {
      for (let n = 0; n < times; n++) {
        const [r] = await db.insert(response).values({ assessmentId: survey, groupTag, submittedOn: "2027-01-03" }).returning();
        await db.insert(answer).values(statements.map((s) => ({ responseId: r.id, itemId: s.id, rating: s.area === lowArea ? 1 : 4, dontKnow: false, comment: null })));
      }
    };
    const suggested = async () => {
      await addSuggestedComms(db, orgA, other, now);
      const { comms } = (await getCommsView(db, orgA, other, now))!;
      await db.delete(changeComm).where(eq(changeComm.changeId, other));
      return comms.map((c) => c.title);
    };
    const nothingLow = await suggested();
    await respond(4, "Operations", "Capacity");
    expect(await suggested()).toEqual(nothingLow);
    // Five in Operations are lowest on capacity; three in Legal, a hidden group, are lowest on why.
    await respond(1, "Operations", "Capacity");
    await respond(3, "Legal", "Understanding why");
    const titles = await suggested();
    expect(titles).toContain("What we are pausing to make room");
    expect(titles).toHaveLength(nothingLow.length + 1);
    expect(titles.join()).not.toMatch(/Legal|about why/);
  });

  it("stops at 100", async () => {
    const other = await createChange(db, orgA, { name: "Full", description: null, startDate: "2026-12-01", goLiveDate: null });
    await db.insert(changeComm).values(Array.from({ length: 100 }, (_, n) => ({ ...comm, title: `T${n}`, orgId: orgA, changeId: other })));
    expect(await createComm(db, orgA, other, comm)).toBe("full");
    expect(await addSuggestedComms(db, orgA, other, now)).toEqual({ result: "full", added: 0 });
  });

  it("keeps organizations apart, and goes with its change", async () => {
    const { id } = (await getCommsView(db, orgA, changeId, now))!.comms[0];
    expect(await getCommsView(db, orgB, changeId, now)).toBeNull();
    expect(await getComm(db, orgB, changeId, id)).toBeNull();
    expect(await getCommById(db, orgB, id)).toBeNull();
    expect(await createComm(db, orgB, changeId, comm)).toBe("missing");
    expect(await addSuggestedComms(db, orgB, changeId, now)).toEqual({ result: "missing", added: 0 });
    for (const call of [updateComm(db, orgB, changeId, id, comm), saveCommBody(db, orgB, changeId, id, "x"), setCommDone(db, orgB, changeId, id, true), deleteComm(db, orgB, changeId, id)])
      expect(await call).toBe(false);
    expect(await deleteComm(db, orgA, changeId, id)).toBe(true);
    await db.delete(change).where(eq(change.id, changeId));
    expect(await db.select().from(changeComm).where(eq(changeComm.changeId, changeId))).toEqual([]);
  });
});
