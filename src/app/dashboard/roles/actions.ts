"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { addExampleRoles, addPathStep, createRoleProfile, deleteRoleProfile, removePathStep, type SaveRoleResult, updateRoleProfile } from "@/lib/data/role-profiles";
import { isUuid } from "@/lib/ids";
import { type ProfileErrors, ROLE_LIMITS, validateProfile } from "@/lib/roles/profiles";

const PATH = "/dashboard/roles";
const rolePath = (id: string) => `${PATH}/${id}`;
const GONE = "This role no longer exists.";

export type SaveRoleState = { error?: string; errors?: ProfileErrors };

const REFUSED: Record<Exclude<SaveRoleResult, { ok: true }>["reason"], SaveRoleState> = {
  "not-found": { error: GONE },
  "title-taken": { errors: { title: "Another role already has this title." } },
  changed: { error: "Someone else changed this role while you were editing, so nothing was saved. Copy what you need, reload the page and try again." },
  "too-many": { error: `You can have up to ${ROLE_LIMITS.profiles} roles. Delete one you no longer use first.` },
};

/** Add a role (no id) or save one, then open it. */
export async function saveRoleAction(profileId: string | null, raw: unknown, version: number): Promise<SaveRoleState> {
  const practitioner = await requirePractitioner();
  if (profileId !== null && !isUuid(String(profileId))) return REFUSED["not-found"];
  const checked = validateProfile(raw);
  if (!checked.ok) return { errors: checked.errors };
  const result = profileId
    ? await updateRoleProfile(getDb(), practitioner.orgId, profileId, checked.profile, Number(version))
    : await createRoleProfile(getDb(), practitioner.orgId, checked.profile);
  if (!result.ok) return REFUSED[result.reason];
  revalidatePath(PATH, "layout");
  redirect(rolePath(result.id));
}

export async function deleteRoleProfileAction(profileId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(profileId)) || !(await deleteRoleProfile(getDb(), practitioner.orgId, profileId))) return { error: GONE };
  revalidatePath(PATH, "layout");
  redirect(PATH);
}

export type StepState = { error?: string; message?: string; fieldErrors?: { to?: string } };

const STEP_REFUSED = {
  "not-found": { error: "One of these roles no longer exists. Reload the page." },
  same: { fieldErrors: { to: "Choose a different role." } },
  duplicate: { fieldErrors: { to: "This role is already on the list." } },
  "too-many": { error: `A role can lead to up to ${ROLE_LIMITS.next} others.` },
} as const;

export async function addPathStepAction(fromId: string, _prev: StepState, form: FormData): Promise<StepState> {
  const practitioner = await requirePractitioner();
  const toId = String(form.get("to") ?? "");
  if (!isUuid(String(fromId))) return STEP_REFUSED["not-found"];
  if (!isUuid(toId)) return { fieldErrors: { to: "Choose a role." } };
  const result = await addPathStep(getDb(), practitioner.orgId, fromId, toId);
  if (result !== "ok") return STEP_REFUSED[result];
  revalidatePath(PATH, "layout");
  return { message: "Next role added." };
}

export async function removePathStepAction(fromId: string, toId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(fromId)) || !isUuid(String(toId)) || !(await removePathStep(getDb(), practitioner.orgId, fromId, toId))) {
    return { error: "This was already taken off the list." };
  }
  revalidatePath(PATH, "layout");
  return {};
}

/** Fill an empty list with the example roles. */
export async function addExampleRolesAction(): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  const result = await addExampleRoles(getDb(), practitioner.orgId);
  if (result === "not-found") return { error: "The examples couldn't be added. Reload the page and try again." };
  // "not-empty": they were added a moment ago, perhaps by a double click. Show them.
  revalidatePath(PATH, "layout");
  return {};
}
