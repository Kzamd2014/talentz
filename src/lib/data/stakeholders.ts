/**
 * Stakeholder maps: for each change, people or roles the practitioner tracks
 * on an influence by support grid. Every function takes the practitioner's
 * organization id and only reads or changes that organization's rows. These
 * rows hold nothing from respondents and are never joined to invites,
 * responses or answers. They are for the organization's practitioners only.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { change, organization, stakeholder, stakeholderMove } from "@/db/schema";
import type { StakeholderInput } from "@/lib/stakeholders/validate";
import { newCodes, stakeholderLabel } from "./pseudonyms";

export type Position = { influence: number; support: number; recordedAt: Date };

/** In pseudonymous mode `name` is the stakeholder's code. */
export type Stakeholder = StakeholderInput & {
  id: string;
  code: string;
  pseudonymous: boolean;
  /** When they were last placed on the grid. */
  placedAt: Date;
  /** Where they were before the latest placement, if they have moved. */
  previous: Position | null;
};

async function ownsChange(db: Db, orgId: string, changeId: string) {
  const [row] = await db
    .select({ id: change.id })
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)));
  return Boolean(row);
}

const fields = {
  id: stakeholder.id,
  name: stakeholderLabel,
  code: stakeholder.code,
  pseudonymous: organization.pseudonymous,
  group: stakeholder.group,
  notes: stakeholder.notes,
  influence: stakeholder.influence,
  support: stakeholder.support,
  action: stakeholder.action,
  actionOwner: stakeholder.actionOwner,
};

/** A change's stakeholders, most influential first, each with where they were before. Null when the change isn't the organization's. */
export async function listStakeholders(db: Db, orgId: string, changeId: string): Promise<Stakeholder[] | null> {
  if (!(await ownsChange(db, orgId, changeId))) return null;
  const rows = await db
    .select(fields)
    .from(stakeholder)
    .innerJoin(organization, eq(organization.id, stakeholder.orgId))
    .where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, changeId)))
    .orderBy(desc(stakeholder.influence), asc(stakeholder.support), asc(stakeholderLabel));
  if (rows.length === 0) return [];
  const moves = await db
    .select()
    .from(stakeholderMove)
    .where(inArray(stakeholderMove.stakeholderId, rows.map((r) => r.id)))
    .orderBy(desc(stakeholderMove.recordedAt), desc(stakeholderMove.id));
  const byStakeholder = new Map<string, Position[]>();
  for (const m of moves) {
    const list = byStakeholder.get(m.stakeholderId) ?? [];
    list.push({ influence: m.influence, support: m.support, recordedAt: m.recordedAt });
    byStakeholder.set(m.stakeholderId, list);
  }
  return rows.map((r) => {
    const [latest, previous] = byStakeholder.get(r.id) ?? [];
    return { ...r, placedAt: latest?.recordedAt ?? new Date(0), previous: previous ?? null };
  });
}

export async function getStakeholder(db: Db, orgId: string, changeId: string, id: string) {
  const [row] = await db
    .select(fields)
    .from(stakeholder)
    .innerJoin(organization, eq(organization.id, stakeholder.orgId))
    .where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, changeId), eq(stakeholder.id, id)));
  return row ?? null;
}

/** Add a stakeholder and record where they start. Null when the change isn't the organization's. */
export async function createStakeholder(db: Db, orgId: string, changeId: string, input: StakeholderInput): Promise<string | null> {
  if (!(await ownsChange(db, orgId, changeId))) return null;
  return db.transaction(async (tx) => {
    const [code] = await newCodes(tx, orgId, "stakeholder", 1);
    const [row] = await tx.insert(stakeholder).values({ orgId, changeId, code, ...input }).returning({ id: stakeholder.id });
    await tx.insert(stakeholderMove).values({ stakeholderId: row.id, influence: input.influence, support: input.support });
    return row.id;
  });
}

/**
 * Save a stakeholder's details. A new place on the grid is kept as a move.
 * A null name keeps the current one (pseudonymous mode doesn't show it).
 */
export async function updateStakeholder(
  db: Db,
  orgId: string,
  changeId: string,
  id: string,
  input: Omit<StakeholderInput, "name"> & { name: string | null },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ influence: stakeholder.influence, support: stakeholder.support })
      .from(stakeholder)
      .where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, changeId), eq(stakeholder.id, id)))
      .for("update");
    if (!before) return false;
    const { name, ...rest } = input;
    await tx
      .update(stakeholder)
      .set(name ? { ...rest, name } : rest)
      .where(eq(stakeholder.id, id));
    if (before.influence !== input.influence || before.support !== input.support) {
      await tx.insert(stakeholderMove).values({ stakeholderId: id, influence: input.influence, support: input.support });
    }
    return true;
  });
}

export async function deleteStakeholder(db: Db, orgId: string, changeId: string, id: string): Promise<boolean> {
  const deleted = await db
    .delete(stakeholder)
    .where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, changeId), eq(stakeholder.id, id)))
    .returning({ id: stakeholder.id });
  return deleted.length > 0;
}
