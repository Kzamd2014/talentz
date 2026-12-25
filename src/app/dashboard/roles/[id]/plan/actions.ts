"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { createPlanWithGoals } from "@/lib/data/dev-plans";
import { getRoleProfile } from "@/lib/data/role-profiles";
import { type GoalInput, type PlanField, validatePlan } from "@/lib/dev-plans/validate";
import { isUuid } from "@/lib/ids";
import type { FieldErrors } from "@/lib/people/validate";
import { goalReason } from "@/lib/roles/compare";
import { competencyKey, levelLabel, ROLE_LIMITS } from "@/lib/roles/profiles";

export type RolePlanErrors = FieldErrors<PlanField> & { person?: string; goals?: string; levels?: Record<string, string> };
export type RolePlanState = { error?: string; errors?: RolePlanErrors };
export type RolePlanInput = { personId: string; title: string; reviewOn: string; goals: { key: string; currentLevel: number }[] };

/**
 * Start a development plan with one goal for each chosen competency of a
 * role. The competency, the level to aim for and the note come from the role
 * in the database; the browser only says who, which, and where they are now.
 */
export async function createRolePlanAction(roleId: string, input: RolePlanInput, version: number): Promise<RolePlanState> {
  const practitioner = await requirePractitioner();
  const db = getDb();
  const role = isUuid(String(roleId)) ? await getRoleProfile(db, practitioner.orgId, roleId) : null;
  if (!role) return { error: "This role no longer exists." };
  if (role.version !== Number(version)) return { error: "This role was changed after you opened this page, so nothing was saved. Reload the page to see what it asks for now." };

  const errors: RolePlanErrors = {};
  const checked = validatePlan({ title: input?.title, reviewOn: input?.reviewOn });
  if (!checked.ok) Object.assign(errors, checked.errors);
  if (!isUuid(String(input?.personId))) errors.person = "Choose who the plan is for.";

  const chosen = new Map((Array.isArray(input?.goals) ? input.goals : []).slice(0, ROLE_LIMITS.competencies).map((g) => [String(g?.key), Number(g?.currentLevel)]));
  const goals: GoalInput[] = [];
  const levels: Record<string, string> = {};
  for (const c of role.competencies) {
    const key = competencyKey(c.name);
    const now = chosen.get(key);
    if (now === undefined) continue;
    if (!Number.isInteger(now) || now < 1 || now > 5) levels[key] = "Choose where they are now.";
    else if (now >= c.level) levels[key] = `That already meets ${levelLabel(c.level)}. Untick this one, or choose a lower level.`;
    else goals.push({ competency: c.name, currentLevel: now, targetLevel: c.level, why: goalReason(role.title, c) });
  }
  if (Object.keys(levels).length) errors.levels = levels;
  else if (!goals.length) errors.goals = "Tick at least one competency to work on.";
  if (!checked.ok || Object.keys(errors).length) return { errors };

  const planId = await createPlanWithGoals(db, practitioner.orgId, input.personId, checked.plan, goals);
  if (!planId) return { errors: { person: "This person is no longer on your People list." } };
  revalidatePath("/dashboard/plans");
  redirect(`/dashboard/plans/${planId}`);
}
