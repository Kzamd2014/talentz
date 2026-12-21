/**
 * Optional fairness fields (Release 5 task 8, docs/release-5-plan.md).
 *
 * - Owners add up to three, each with its own choices (for example gender,
 *   or an age band). None exist until an owner adds one.
 * - Practitioners fill them in for people by hand or by CSV import.
 * - Never in the open API, never sent to AI, never shown to managers: only
 *   dashboard pages, the CSV import, the person's own data download and the
 *   fairness check (tasks 9 to 11) read them. A guard test keeps it so.
 * - Removing a field deletes every value it holds.
 * Callers check the user is an owner (for fields) or a practitioner.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { fairnessField, fairnessValue, person } from "@/db/schema";

export const MAX_FAIRNESS_FIELDS = 3;
export const MAX_CHOICES = 12;
export const FIELD_NAME_MAX = 40;
export const CHOICE_MAX = 40;

export type FairnessField = { id: string; name: string; choices: string[] };

const tidy = (v: string) => v.trim().replace(/\s+/g, " ");

export async function listFairnessFields(db: Db, orgId: string): Promise<FairnessField[]> {
  return db
    .select({ id: fairnessField.id, name: fairnessField.name, choices: fairnessField.choices })
    .from(fairnessField)
    .where(eq(fairnessField.orgId, orgId))
    .orderBy(asc(fairnessField.createdAt), asc(fairnessField.name));
}

export type FieldInput = { name: string; choices: string };
export type FieldResult =
  | { ok: true; id: string; name?: string; cleared?: number }
  | { ok: false; errors: Partial<Record<"name" | "choices", string>> }
  | { ok: false; reason: "too-many" | "not-found" };

/** Choices typed one per line or comma-separated: tidied, without repeats. */
export function parseChoices(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const c = tidy(raw);
    if (!c || seen.has(c.toLowerCase())) continue;
    seen.add(c.toLowerCase());
    out.push(c);
  }
  return out;
}

function check(input: FieldInput) {
  const name = tidy(input.name);
  const choices = parseChoices(input.choices);
  const errors: Partial<Record<"name" | "choices", string>> = {};
  if (!name) errors.name = "Give the field a name, such as Gender or Age band.";
  else if (name.length > FIELD_NAME_MAX) errors.name = `Keep the name under ${FIELD_NAME_MAX} characters.`;
  if (choices.length < 2) errors.choices = "Add at least two choices, one per line.";
  else if (choices.length > MAX_CHOICES) errors.choices = `Use at most ${MAX_CHOICES} choices.`;
  else if (choices.some((c) => c.length > CHOICE_MAX)) errors.choices = `Keep each choice under ${CHOICE_MAX} characters.`;
  return { name, choices, errors };
}

/** Add a field (owners). At most three per organization. */
export async function addFairnessField(db: Db, orgId: string, input: FieldInput): Promise<FieldResult> {
  const { name, choices, errors } = check(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  return db.transaction(async (tx) => {
    const existing = await tx.select({ id: fairnessField.id, name: fairnessField.name }).from(fairnessField).where(eq(fairnessField.orgId, orgId)).for("update");
    if (existing.length >= MAX_FAIRNESS_FIELDS) return { ok: false, reason: "too-many" } as const;
    if (existing.some((f) => f.name.toLowerCase() === name.toLowerCase())) return { ok: false, errors: { name: "There is already a field with this name." } } as const;
    const [row] = await tx.insert(fairnessField).values({ orgId, name, choices }).returning({ id: fairnessField.id });
    return { ok: true, id: row.id } as const;
  });
}

/**
 * Change a field's choices (owners). A value whose choice was taken away is
 * deleted, so every stored value is always one of the choices.
 */
export async function updateFairnessChoices(db: Db, orgId: string, fieldId: string, choicesText: string): Promise<FieldResult> {
  const [field] = await db.select().from(fairnessField).where(and(eq(fairnessField.orgId, orgId), eq(fairnessField.id, fieldId)));
  if (!field) return { ok: false, reason: "not-found" };
  const { choices, errors } = check({ name: field.name, choices: choicesText });
  if (errors.choices) return { ok: false, errors: { choices: errors.choices } };
  const cleared = await db.transaction(async (tx) => {
    await tx.update(fairnessField).set({ choices }).where(eq(fairnessField.id, fieldId));
    const kept = new Set(choices);
    const values = await tx.select().from(fairnessValue).where(eq(fairnessValue.fieldId, fieldId));
    const gone = values.filter((v) => !kept.has(v.value)).map((v) => v.personId);
    if (gone.length) await tx.delete(fairnessValue).where(and(eq(fairnessValue.fieldId, fieldId), inArray(fairnessValue.personId, gone)));
    return gone.length;
  });
  return { ok: true, id: fieldId, name: field.name, cleared };
}

/** Turn a field off: the field and every value it holds are deleted. Returns its name and how many values went. */
export async function removeFairnessField(db: Db, orgId: string, fieldId: string): Promise<{ name: string; values: number } | null> {
  return db.transaction(async (tx) => {
    const [field] = await tx.select({ id: fairnessField.id, name: fairnessField.name }).from(fairnessField).where(and(eq(fairnessField.orgId, orgId), eq(fairnessField.id, fieldId)));
    if (!field) return null;
    const deleted = await tx.delete(fairnessValue).where(eq(fairnessValue.fieldId, fieldId)).returning({ personId: fairnessValue.personId });
    await tx.delete(fairnessField).where(eq(fairnessField.id, fieldId));
    return { name: field.name, values: deleted.length };
  });
}

/** One person's values, by field id. */
export async function getPersonFairness(db: Db, orgId: string, personId: string): Promise<Record<string, string>> {
  const rows = await db
    .select({ fieldId: fairnessValue.fieldId, value: fairnessValue.value })
    .from(fairnessValue)
    .innerJoin(fairnessField, and(eq(fairnessField.id, fairnessValue.fieldId), eq(fairnessField.orgId, orgId)))
    .innerJoin(person, and(eq(person.id, fairnessValue.personId), eq(person.orgId, orgId)))
    .where(eq(fairnessValue.personId, personId));
  return Object.fromEntries(rows.map((r) => [r.fieldId, r.value]));
}

/**
 * Set a person's values: field id to a choice, or "" to clear. Unknown
 * fields and values that aren't one of the choices are refused.
 */
export async function setPersonFairness(db: Db, orgId: string, personId: string, values: Record<string, string>): Promise<"ok" | "not-found" | "bad-value"> {
  const fields = await listFairnessFields(db, orgId);
  const [owned] = await db.select({ id: person.id }).from(person).where(and(eq(person.orgId, orgId), eq(person.id, personId)));
  if (!owned) return "not-found";
  const byId = new Map(fields.map((f) => [f.id, f]));
  for (const [fieldId, value] of Object.entries(values)) {
    const f = byId.get(fieldId);
    if (!f || (value !== "" && !f.choices.includes(value))) return "bad-value";
  }
  await db.transaction(async (tx) => {
    for (const [fieldId, value] of Object.entries(values)) {
      await tx.delete(fairnessValue).where(and(eq(fairnessValue.fieldId, fieldId), eq(fairnessValue.personId, personId)));
      if (value) await tx.insert(fairnessValue).values({ fieldId, personId, value });
    }
  });
  return "ok";
}

/** Values for many people at once (CSV import, the fairness check): person id to field id to value. */
export async function fairnessValuesFor(db: Db, orgId: string, personIds: string[]): Promise<Map<string, Record<string, string>>> {
  const out = new Map<string, Record<string, string>>();
  if (personIds.length === 0) return out;
  const rows = await db
    .select({ personId: fairnessValue.personId, fieldId: fairnessValue.fieldId, value: fairnessValue.value })
    .from(fairnessValue)
    .innerJoin(fairnessField, and(eq(fairnessField.id, fairnessValue.fieldId), eq(fairnessField.orgId, orgId)))
    .where(inArray(fairnessValue.personId, personIds));
  for (const r of rows) out.set(r.personId, { ...(out.get(r.personId) ?? {}), [r.fieldId]: r.value });
  return out;
}
