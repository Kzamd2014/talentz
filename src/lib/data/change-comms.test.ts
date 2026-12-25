/** Messages and training against a real Postgres (skipped without DATABASE_URL; always runs in CI). */
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { change, changeComm, organization } from "@/db/schema";
import type { CommInput } from "@/lib/comms/validate";
import { practitionerEntry } from "./calendar";
import { addSuggestedComms, createComm, deleteComm, getComm, getCommById, getCommsView, saveCommBody, setCommDone, updateComm } from "./change-comms";
import { createImpact } from "./change-impacts";
import { createChange } from "./changes";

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
