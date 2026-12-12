/**
 * Adoption tracking: for each change, measures the practitioner defines and
 * the values they record by date. Every function takes the practitioner's
 * organization id and only reads or changes that organization's rows. These
 * rows hold team or organization figures, never anything about a respondent.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { adoptionMeasure, adoptionValue, change } from "@/db/schema";
import type { MeasureInput, ValueRow } from "@/lib/adoption/validate";

export type Measure = MeasureInput & { id: string; values: (ValueRow & { id: string })[] };

async function ownsChange(db: Db, orgId: string, changeId: string) {
  const [row] = await db
    .select({ id: change.id })
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)));
  return Boolean(row);
}

const measureWhere = (orgId: string, changeId: string, id: string) =>
  and(eq(adoptionMeasure.orgId, orgId), eq(adoptionMeasure.changeId, changeId), eq(adoptionMeasure.id, id));

/** A change's measures in the order they were added, each with its values oldest first. Null when the change isn't the organization's. */
export async function listMeasures(db: Db, orgId: string, changeId: string): Promise<Measure[] | null> {
  if (!(await ownsChange(db, orgId, changeId))) return null;
  const measures = await db
    .select({ id: adoptionMeasure.id, name: adoptionMeasure.name, unit: adoptionMeasure.unit, target: adoptionMeasure.target })
    .from(adoptionMeasure)
    .where(and(eq(adoptionMeasure.orgId, orgId), eq(adoptionMeasure.changeId, changeId)))
    .orderBy(asc(adoptionMeasure.createdAt), asc(adoptionMeasure.name));
  if (measures.length === 0) return [];
  const values = await db
    .select()
    .from(adoptionValue)
    .where(inArray(adoptionValue.measureId, measures.map((m) => m.id)))
    .orderBy(asc(adoptionValue.recordedOn));
  return measures.map((m) => ({
    ...m,
    values: values.filter((v) => v.measureId === m.id).map((v) => ({ id: v.id, recordedOn: v.recordedOn, value: v.value })),
  }));
}

export async function getMeasure(db: Db, orgId: string, changeId: string, id: string) {
  const [row] = await db
    .select({ id: adoptionMeasure.id, name: adoptionMeasure.name, unit: adoptionMeasure.unit, target: adoptionMeasure.target })
    .from(adoptionMeasure)
    .where(measureWhere(orgId, changeId, id));
  return row ?? null;
}

export async function createMeasure(db: Db, orgId: string, changeId: string, input: MeasureInput): Promise<string | null> {
  if (!(await ownsChange(db, orgId, changeId))) return null;
  const [row] = await db.insert(adoptionMeasure).values({ orgId, changeId, ...input }).returning({ id: adoptionMeasure.id });
  return row.id;
}

export async function updateMeasure(db: Db, orgId: string, changeId: string, id: string, input: MeasureInput) {
  const updated = await db.update(adoptionMeasure).set(input).where(measureWhere(orgId, changeId, id)).returning({ id: adoptionMeasure.id });
  return updated.length > 0;
}

export async function deleteMeasure(db: Db, orgId: string, changeId: string, id: string) {
  const deleted = await db.delete(adoptionMeasure).where(measureWhere(orgId, changeId, id)).returning({ id: adoptionMeasure.id });
  return deleted.length > 0;
}

/** Record values for a measure. A value for a day that already has one replaces it. Returns how many were saved, or null. */
export async function recordValues(db: Db, orgId: string, changeId: string, measureId: string, rows: ValueRow[]): Promise<number | null> {
  if (!(await getMeasure(db, orgId, changeId, measureId))) return null;
  if (rows.length === 0) return 0;
  await db
    .insert(adoptionValue)
    .values(rows.map((r) => ({ measureId, recordedOn: r.recordedOn, value: r.value })))
    .onConflictDoUpdate({ target: [adoptionValue.measureId, adoptionValue.recordedOn], set: { value: sql`excluded.value` } });
  return rows.length;
}

export async function deleteValue(db: Db, orgId: string, changeId: string, measureId: string, valueId: string) {
  if (!(await getMeasure(db, orgId, changeId, measureId))) return false;
  const deleted = await db
    .delete(adoptionValue)
    .where(and(eq(adoptionValue.measureId, measureId), eq(adoptionValue.id, valueId)))
    .returning({ id: adoptionValue.id });
  return deleted.length > 0;
}
