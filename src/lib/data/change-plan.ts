/**
 * Change plans: one per change, drafted from the change's own data and then
 * edited by the practitioner. Readiness figures and themes come only from
 * getResults, for the latest round that passed the floor. Stakeholders reach
 * the AI only as group and grid position (see changePlanPrompt).
 */
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, type ChangePlanContent, change, changePlan, organization, stakeholder, template } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { draftChangePlanWithAi } from "@/lib/ai/write";
import { byStage, type ChangePlanInputs, draftChangePlan, MAX_CHANGE_ITEMS, validateChangePlan } from "@/lib/changes/plan";
import { checkGaps } from "@/lib/checks/result";
import { type PlanProgress, statusChanges, withIds } from "@/lib/plan/progress";
import { readinessView } from "@/lib/readiness/view";
import { listMeasures } from "./adoption";
import { aiClient } from "./ai";
import { readChecks } from "./change-checks";
import { getChange } from "./changes";
import { readProgress, syncProgress } from "./plan-progress";
import { getResults } from "./results";
import { listStakeholders } from "./stakeholders";
import { isPseudonymous, swapNames } from "./pseudonyms";

/**
 * In pseudonymous mode, a saved plan written while names showed (for example
 * "Win support from Sam Lee") gets each stakeholder's code in place of their
 * name before it leaves the server. A plan saved while the mode is on is shown
 * as typed, like other free text: only an owner's recorded reveal may link a
 * name to a code.
 */
async function hideStakeholderNames(db: Db, orgId: string, changeId: string, stored: ChangePlanContent): Promise<ChangePlanContent> {
  const content = { ...stored, items: withIds(stored.items) };
  if (content.savedWithCodes) return content;
  const pairs = await db
    .select({ name: stakeholder.name, code: stakeholder.code })
    .from(stakeholder)
    .innerJoin(organization, eq(organization.id, stakeholder.orgId))
    .where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, changeId), eq(organization.pseudonymous, true)));
  if (!pairs.length) return content;
  const swap = (text: string | undefined) => (text === undefined ? undefined : swapNames(text, pairs));
  return {
    ...content,
    items: content.items.map((item) => {
      const out = { ...item, title: swapNames(item.title, pairs) };
      for (const key of ["detail", "owner", "due"] as const) if (item[key] !== undefined) out[key] = swap(item[key]);
      return out;
    }),
  };
}

/** Everything a draft is built from, all scoped to the organization. Null when the change isn't the organization's. */
export async function changePlanInputs(db: Db, orgId: string, changeId: string): Promise<{ name: string; inputs: ChangePlanInputs } | null> {
  const found = await getChange(db, orgId, changeId);
  if (!found) return null;
  const [stakeholders, measures, checks] = await Promise.all([
    listStakeholders(db, orgId, changeId),
    listMeasures(db, orgId, changeId),
    readChecks(db, orgId, changeId),
  ]);

  // The latest round with results to show. getResults applies the floor.
  let readiness: ChangePlanInputs["readiness"] = null;
  let suggestions = new Map<string, string[]>();
  for (const a of [...found.assessments].reverse()) {
    const results = await getResults(db, orgId, a.id);
    if (results.state !== "ready") continue;
    const view = readinessView(results);
    readiness = {
      round: a.roundLabel ?? a.name,
      dimensions: view.dimensions,
      themes: results.themes.map((t) => ({ name: t.name, count: t.count })),
    };
    const [row] = await db
      .select({ content: template.content })
      .from(assessment)
      .innerJoin(template, eq(template.id, assessment.templateId))
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, a.id)));
    suggestions = new Map((row?.content.competencies ?? []).map((c) => [c.name, c.suggestions ?? []]));
    break;
  }

  return {
    name: found.name,
    inputs: {
      goLiveDate: found.goLiveDate,
      readiness,
      suggestions,
      stakeholders: stakeholders ?? [],
      adoption: (measures ?? []).map((m) => ({ name: m.name, unit: m.unit, target: m.target, latest: m.values.at(-1)?.value ?? null })),
      checks: checkGaps({ sponsor: checks.sponsor?.answers, risk: checks.risk?.answers }),
    },
  };
}

export type ChangePlanView = {
  name: string;
  plan: ChangePlanContent;
  progress: PlanProgress;
  saved: boolean;
  /** Whether people show as codes. */
  pseudonymous: boolean;
  updatedAt: Date | null;
  /** The readiness round the draft drew on, if any. */
  round: string | null;
};

/** The saved plan, or a fresh template draft. With draft: true, always a fresh draft. Null when the change isn't the organization's. */
export async function getChangePlan(db: Db, orgId: string, changeId: string, options: { draft?: boolean } = {}): Promise<ChangePlanView | null> {
  const gathered = await changePlanInputs(db, orgId, changeId);
  if (!gathered) return null;
  const round = gathered.inputs.readiness?.round ?? null;
  const pseudonymous = await isPseudonymous(db, orgId);
  const [saved] = options.draft ? [] : await db.select().from(changePlan).where(eq(changePlan.changeId, changeId));
  if (saved) {
    const plan = await hideStakeholderNames(db, orgId, changeId, saved.content);
    return { name: gathered.name, plan, progress: await readProgress(db, "change-plan", saved.id), saved: true, pseudonymous, updatedAt: saved.updatedAt, round };
  }
  return { name: gathered.name, plan: { items: withIds(draftChangePlan(gathered.inputs).items) }, progress: {}, saved: false, pseudonymous, updatedAt: null, round };
}

/** The saved plan for the change report, or null. */
export async function getSavedChangePlan(db: Db, orgId: string, changeId: string) {
  const [row] = await db
    .select({ id: changePlan.id, content: changePlan.content, updatedAt: changePlan.updatedAt })
    .from(changePlan)
    .innerJoin(change, eq(change.id, changePlan.changeId))
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)));
  if (!row) return null;
  return { updatedAt: row.updatedAt, progress: await readProgress(db, "change-plan", row.id), content: await hideStakeholderNames(db, orgId, changeId, row.content) };
}

async function ownsChange(db: Db, orgId: string, changeId: string) {
  const [row] = await db
    .select({ id: change.id })
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)));
  return Boolean(row);
}

export async function saveChangePlan(
  db: Db,
  orgId: string,
  changeId: string,
  input: unknown,
  source: "template" | "ai" = "template",
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await ownsChange(db, orgId, changeId))) return { ok: false, error: "This change no longer exists." };
  const check = validateChangePlan(input);
  if (!check.ok) return check;
  const content: ChangePlanContent = {
    items: check.plan.items.map((i) => ({ ...i, id: i.id ?? randomUUID() })),
    ...((await isPseudonymous(db, orgId)) ? { savedWithCodes: true } : {}),
  };
  await db.transaction(async (tx) => {
    // The same lock addGapsToPlan takes, so the two never write a first plan at once.
    await tx.select({ id: change.id }).from(change).where(eq(change.id, changeId)).for("update");
    const [plan] = await tx
      .insert(changePlan)
      .values({ changeId, content, generatedBy: source })
      .onConflictDoUpdate({ target: changePlan.changeId, set: { content, generatedBy: source, updatedAt: new Date() } })
      .returning({ id: changePlan.id });
    await syncProgress(tx, "change-plan", plan.id, content.items.map((i) => i.id!), statusChanges(input));
  });
  return { ok: true };
}

export type AddGapsResult = { result: "saved" | "full" | "missing"; added: number; /** There was no saved plan, so the draft was saved with them. */ drafted: boolean };

/**
 * Add the actions for some gaps in the sponsor and risk checks to the change
 * plan. Only ids of gaps the checks show now are used, and one already in the
 * plan is skipped. Everything else in a saved plan stays exactly as it is,
 * statuses included. With no saved plan, the draft is saved with them in it.
 */
export async function addGapsToPlan(db: Db, orgId: string, changeId: string, gapIds: string[]): Promise<AddGapsResult> {
  const checks = await readChecks(db, orgId, changeId);
  const gaps = checkGaps({ sponsor: checks.sponsor?.answers, risk: checks.risk?.answers });
  // Read before the draft, so a draft holding names is never marked as holding only codes.
  const codes = await isPseudonymous(db, orgId);
  const draft = (await getSavedChangePlan(db, orgId, changeId)) ? null : await getChangePlan(db, orgId, changeId, { draft: true });
  return db.transaction(async (tx): Promise<AddGapsResult> => {
    // Locks the change, so two adds at once can't both write the plan.
    const [owned] = await tx
      .select({ id: change.id })
      .from(change)
      .where(and(eq(change.orgId, orgId), eq(change.id, changeId)))
      .for("update");
    if (!owned) return { result: "missing", added: 0, drafted: false };
    const [saved] = await tx.select().from(changePlan).where(eq(changePlan.changeId, changeId)).for("update");
    // The draft suggests some gaps by itself; only the chosen ones go in.
    const suggested = new Set(gaps.map((g) => g.id));
    const current = saved ? withIds(saved.content.items) : (draft?.plan.items ?? []).filter((i) => !suggested.has(i.id ?? ""));
    const there = new Set(current.map((i) => i.id));
    const fresh = gaps.filter((g) => gapIds.includes(g.id) && !there.has(g.id)).map((g) => g.action);
    if (!fresh.length) return { result: "saved", added: 0, drafted: false };
    if (current.length + fresh.length > MAX_CHANGE_ITEMS) return { result: "full", added: 0, drafted: false };
    const items = byStage([...current, ...fresh]);
    if (saved) await tx.update(changePlan).set({ content: { ...saved.content, items }, updatedAt: new Date() }).where(eq(changePlan.id, saved.id));
    else await tx.insert(changePlan).values({ changeId, content: { items, ...(codes && draft?.pseudonymous ? { savedWithCodes: true } : {}) }, generatedBy: "template" });
    return { result: "saved", added: fresh.length, drafted: !saved };
  });
}

/** Throw away the saved plan, so a fresh draft is shown. */
export async function resetChangePlan(db: Db, orgId: string, changeId: string): Promise<boolean> {
  if (!(await ownsChange(db, orgId, changeId))) return false;
  await db.delete(changePlan).where(eq(changePlan.changeId, changeId));
  return true;
}

const AI_FAILED = "The AI couldn't write this just now, so the plan without AI is shown. You can try again later.";

export type AiChangePlanResult = { ok: true; plan: ChangePlanContent } | { ok: false; error: string; plan?: ChangePlanContent };

/** An AI-drafted plan for the editor. Nothing is saved. If the AI fails or is slow, the template draft comes back instead. */
export async function draftAiChangePlan(db: Db, orgId: string, changeId: string, client?: AiClient, timeoutMs?: number): Promise<AiChangePlanResult> {
  const gathered = await changePlanInputs(db, orgId, changeId);
  if (!gathered) return { ok: false, error: "This change no longer exists." };
  const ai = await aiClient(db, orgId, client);
  if (!ai) return { ok: false, error: "Add an AI provider in Settings first." };
  try {
    return { ok: true, plan: await draftChangePlanWithAi(ai, gathered.name, gathered.inputs, timeoutMs) };
  } catch (error) {
    console.error("AI change plan failed:", error instanceof Error ? error.message : error);
    return { ok: false, error: AI_FAILED, plan: draftChangePlan(gathered.inputs) };
  }
}
