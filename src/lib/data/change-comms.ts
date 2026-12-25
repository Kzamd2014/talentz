/**
 * Messages and training planned for a change. Every function takes the
 * practitioner's organization id and only reads or changes that
 * organization's rows. Suggestions use the dates, what was recorded under
 * "Who is affected" and the area everyone together scored lowest, through
 * getResults, so never below the anonymity floor and never by group.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { change, changeComm } from "@/db/schema";
import { notYetPlanned, suggestComms, type Uncovered, uncovered } from "@/lib/comms/suggest";
import { type CommInput, MAX_COMMS } from "@/lib/comms/validate";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { weakest } from "@/lib/rehearsal/audiences";
import { type ChangeImpact, listImpacts } from "./change-impacts";
import { getChange } from "./changes";
import { latestReadiness } from "./rehearsal";

export type Comm = CommInput & { id: string; doneOn: string | null };

const fields = {
  id: changeComm.id,
  kind: changeComm.kind,
  audience: changeComm.audience,
  title: changeComm.title,
  sender: changeComm.sender,
  channel: changeComm.channel,
  onDate: changeComm.onDate,
  body: changeComm.body,
  doneOn: changeComm.doneOn,
};
const mine = (orgId: string, changeId: string, id: string) => and(eq(changeComm.orgId, orgId), eq(changeComm.changeId, changeId), eq(changeComm.id, id));
const readComms = (db: Pick<Db, "select">, orgId: string, changeId: string): Promise<Comm[]> =>
  db
    .select(fields)
    .from(changeComm)
    .where(and(eq(changeComm.orgId, orgId), eq(changeComm.changeId, changeId)))
    .orderBy(sql`${changeComm.onDate} asc nulls last`, asc(changeComm.createdAt), asc(changeComm.title));

async function suggestions(db: Db, orgId: string, changeId: string, impacts: ChangeImpact[], now: Date): Promise<CommInput[]> {
  const found = await getChange(db, orgId, changeId);
  if (!found) return [];
  const readiness = await latestReadiness(db, orgId, found.assessments);
  // Overall figures only: a group's own low area never picks what is said to it.
  const concern = weakest(readiness?.view.dimensions ?? [])[0]?.concern ?? null;
  return suggestComms({ today: isoDay(now), startDate: found.startDate, goLiveDate: found.goLiveDate, impacts, concern });
}

export type CommsView = { comms: Comm[]; uncovered: Uncovered[]; groups: string[]; suggested: number };

/** The plan in date order, groups with nothing planned for them, and how many suggestions aren't in it. Null when the change isn't the organization's. */
export async function getCommsView(db: Db, orgId: string, changeId: string, now = new Date()): Promise<CommsView | null> {
  const affected = await listImpacts(db, orgId, changeId);
  if (!affected) return null;
  const [comms, suggested] = await Promise.all([readComms(db, orgId, changeId), suggestions(db, orgId, changeId, affected.impacts, now)]);
  return {
    comms,
    uncovered: uncovered(affected.impacts, comms),
    groups: [...affected.impacts.map((i) => i.group), ...affected.missing],
    suggested: notYetPlanned(suggested, comms).length,
  };
}

export async function getComm(db: Db, orgId: string, changeId: string, id: string): Promise<Comm | null> {
  const [row] = await db.select(fields).from(changeComm).where(mine(orgId, changeId, id));
  return row ?? null;
}

/** For a calendar entry, which names only the item. */
export async function getCommById(db: Db, orgId: string, id: string): Promise<Comm | null> {
  const [row] = await db
    .select(fields)
    .from(changeComm)
    .where(and(eq(changeComm.orgId, orgId), eq(changeComm.id, id)));
  return row ?? null;
}

export type AddResult = "saved" | "full" | "missing";

/** Locks the change, so adding twice at once can't pass the limit or repeat suggestions. */
async function addComms(db: Db, orgId: string, changeId: string, pick: (planned: Comm[]) => CommInput[]): Promise<{ result: AddResult; added: number }> {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: change.id })
      .from(change)
      .where(and(eq(change.orgId, orgId), eq(change.id, changeId)))
      .for("update");
    if (!owned) return { result: "missing", added: 0 };
    const planned = await readComms(tx, orgId, changeId);
    const rows = pick(planned);
    if (planned.length + rows.length > MAX_COMMS) return { result: "full", added: 0 };
    if (rows.length) await tx.insert(changeComm).values(rows.map((r) => ({ orgId, changeId, ...r })));
    return { result: "saved", added: rows.length };
  });
}

export async function createComm(db: Db, orgId: string, changeId: string, input: CommInput): Promise<AddResult> {
  return (await addComms(db, orgId, changeId, () => [input])).result;
}

/** Add every suggestion that isn't in the plan yet. */
export async function addSuggestedComms(db: Db, orgId: string, changeId: string, now = new Date()) {
  const affected = await listImpacts(db, orgId, changeId);
  if (!affected) return { result: "missing" as const, added: 0 };
  const suggested = await suggestions(db, orgId, changeId, affected.impacts, now);
  return addComms(db, orgId, changeId, (planned) => notYetPlanned(suggested, planned));
}

async function update(db: Db, orgId: string, changeId: string, id: string, values: Partial<CommInput & { doneOn: string | null }>) {
  const rows = await db.update(changeComm).set(values).where(mine(orgId, changeId, id)).returning({ id: changeComm.id });
  return rows.length > 0;
}

export const updateComm = (db: Db, orgId: string, changeId: string, id: string, input: CommInput) => update(db, orgId, changeId, id, input);

/** Save only what a message says, from the rehearsal. */
export const saveCommBody = (db: Db, orgId: string, changeId: string, id: string, body: string | null) => update(db, orgId, changeId, id, { body });

export const setCommDone = (db: Db, orgId: string, changeId: string, id: string, done: boolean, now = new Date()) =>
  update(db, orgId, changeId, id, { doneOn: done ? isoDay(now) : null });

export async function deleteComm(db: Db, orgId: string, changeId: string, id: string): Promise<boolean> {
  const rows = await db.delete(changeComm).where(mine(orgId, changeId, id)).returning({ id: changeComm.id });
  return rows.length > 0;
}
