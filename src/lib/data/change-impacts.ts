/**
 * Who a change affects, group by group. Every function takes the
 * practitioner's organization id and only reads or changes that
 * organization's rows. These rows describe groups in the practitioner's own
 * words; they are never joined to invites, responses or answers.
 */
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { change, changeImpact } from "@/db/schema";
import { type ImpactInput, overallSize } from "@/lib/affected/validate";
import { groupKey } from "@/lib/changes/load";
import { affectedGroups } from "./affected-groups";

export type ChangeImpact = ImpactInput & { id: string };
/** "taken" means the change already has this group. */
export type SaveImpactResult = "saved" | "taken" | "missing";

const fields = {
  id: changeImpact.id,
  group: changeImpact.group,
  people: changeImpact.people,
  sizes: changeImpact.sizes,
  before: changeImpact.before,
  after: changeImpact.after,
};
const mine = (orgId: string, changeId: string, id: string) =>
  and(eq(changeImpact.orgId, orgId), eq(changeImpact.changeId, changeId), eq(changeImpact.id, id));

/**
 * A change's recorded groups, most affected first, and the groups known from
 * its stakeholder map and invites that have nothing recorded yet. Null when
 * the change isn't the organization's.
 */
export async function listImpacts(db: Db, orgId: string, changeId: string): Promise<{ impacts: ChangeImpact[]; missing: string[] } | null> {
  const [owned] = await db
    .select({ id: change.id })
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)));
  if (!owned) return null;
  const [rows, groups] = await Promise.all([
    db
      .select(fields)
      .from(changeImpact)
      .where(and(eq(changeImpact.orgId, orgId), eq(changeImpact.changeId, changeId)))
      .orderBy(asc(changeImpact.group)),
    affectedGroups(db, orgId),
  ]);
  const recorded = new Set(rows.map((r) => groupKey(groups.shownAs(r.group))));
  return {
    impacts: rows.sort((a, b) => overallSize(b.sizes) - overallSize(a.sizes)),
    missing: groups.namesFor(changeId).filter((name) => !recorded.has(groupKey(name))),
  };
}

export async function getImpactOnGroup(db: Db, orgId: string, changeId: string, id: string): Promise<ChangeImpact | null> {
  const [row] = await db.select(fields).from(changeImpact).where(mine(orgId, changeId, id));
  return row ?? null;
}

/** Locks the change, so two saves can't both add the same group. */
async function groupTaken(tx: Pick<Db, "select">, orgId: string, changeId: string, group: string, exceptId?: string): Promise<SaveImpactResult | null> {
  const [owned] = await tx
    .select({ id: change.id })
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)))
    .for("update");
  if (!owned) return "missing";
  const [same] = await tx
    .select({ id: changeImpact.id })
    .from(changeImpact)
    .where(and(eq(changeImpact.changeId, changeId), sql`lower(${changeImpact.group}) = lower(${group})`, exceptId ? ne(changeImpact.id, exceptId) : undefined));
  return same ? "taken" : null;
}

export async function createImpact(db: Db, orgId: string, changeId: string, input: ImpactInput): Promise<SaveImpactResult> {
  return db.transaction(async (tx) => {
    const stop = await groupTaken(tx, orgId, changeId, input.group);
    if (stop) return stop;
    await tx.insert(changeImpact).values({ orgId, changeId, ...input });
    return "saved";
  });
}

export async function updateImpact(db: Db, orgId: string, changeId: string, id: string, input: ImpactInput): Promise<SaveImpactResult> {
  return db.transaction(async (tx) => {
    const stop = await groupTaken(tx, orgId, changeId, input.group, id);
    if (stop) return stop;
    const updated = await tx.update(changeImpact).set(input).where(mine(orgId, changeId, id)).returning({ id: changeImpact.id });
    return updated.length ? "saved" : "missing";
  });
}

export async function deleteImpact(db: Db, orgId: string, changeId: string, id: string): Promise<boolean> {
  const deleted = await db.delete(changeImpact).where(mine(orgId, changeId, id)).returning({ id: changeImpact.id });
  return deleted.length > 0;
}
