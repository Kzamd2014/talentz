"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import {
  addSuccessor,
  createRole,
  deleteRole,
  readReadiness,
  removeSuccessor,
  type RoleInput,
  type RoleResult,
  SUCCESSOR_NOTE_MAX,
  TITLE_MAX,
  updateRole,
  updateSuccessor,
} from "@/lib/data/succession";
import { isUuid } from "@/lib/ids";

const PATH = "/dashboard/succession";
const rolePath = (id: string) => `${PATH}/${id}`;

export type RoleState = { error?: string; message?: string; fieldErrors?: { title?: string; team?: string; holder?: string } };

function readRole(form: FormData): RoleInput | RoleState {
  const title = String(form.get("title") ?? "").trim();
  const teamId = String(form.get("team") ?? "");
  const holder = String(form.get("holder") ?? "");
  const fieldErrors: RoleState["fieldErrors"] = {};
  if (!title) fieldErrors.title = "Give the role a title, for example \"Head of Sales\".";
  else if (title.length > TITLE_MAX) fieldErrors.title = `Use ${TITLE_MAX} characters or fewer.`;
  if (teamId && !isUuid(teamId)) fieldErrors.team = "Choose a team from the list.";
  if (holder && !isUuid(holder)) fieldErrors.holder = "Choose someone from the list.";
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  return { title, teamId: teamId || null, holderPersonId: holder || null };
}

const ROLE_REFUSED: Record<Exclude<RoleResult, { ok: true }>["reason"], RoleState> = {
  title: { fieldErrors: { title: "Give the role a title." } },
  team: { fieldErrors: { team: "That team no longer exists. Choose again." } },
  holder: { fieldErrors: { holder: "That person is no longer on the list. Choose again." } },
  "not-found": { error: "This role no longer exists." },
};

export async function createRoleAction(_prev: RoleState, form: FormData): Promise<RoleState> {
  const practitioner = await requirePractitioner();
  const input = readRole(form);
  if (!("title" in input)) return input;
  const result = await createRole(getDb(), practitioner.orgId, input);
  if (!result.ok) return ROLE_REFUSED[result.reason];
  revalidatePath(PATH);
  redirect(rolePath(result.id));
}

export async function updateRoleAction(roleId: string, _prev: RoleState, form: FormData): Promise<RoleState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(roleId)) return ROLE_REFUSED["not-found"];
  const input = readRole(form);
  if (!("title" in input)) return input;
  const result = await updateRole(getDb(), practitioner.orgId, roleId, input);
  if (!result.ok) return ROLE_REFUSED[result.reason];
  revalidatePath(rolePath(roleId));
  revalidatePath(PATH);
  return { message: "Role saved." };
}

export async function deleteRoleAction(roleId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(roleId) || !(await deleteRole(getDb(), practitioner.orgId, roleId))) return { error: "This role no longer exists." };
  revalidatePath(PATH);
  redirect(PATH);
}

export type SuccessorState = { error?: string; message?: string; fieldErrors?: { person?: string; readiness?: string; note?: string } };

const SUCCESSOR_REFUSED = {
  "not-found": { error: "This role or person no longer exists." },
  holder: { fieldErrors: { person: "They hold this role now. Choose someone else." } },
  duplicate: { fieldErrors: { person: "They're already a successor for this role." } },
  note: { fieldErrors: { note: `Keep the note to ${SUCCESSOR_NOTE_MAX} characters.` } },
} as const;

export async function addSuccessorAction(roleId: string, _prev: SuccessorState, form: FormData): Promise<SuccessorState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(roleId)) return SUCCESSOR_REFUSED["not-found"];
  const personId = String(form.get("person") ?? "");
  const readiness = readReadiness(form.get("readiness"));
  const note = String(form.get("note") ?? "");
  if (!isUuid(personId)) return { fieldErrors: { person: "Choose someone from the list." } };
  if (!readiness) return { fieldErrors: { readiness: "Choose how ready they are." } };
  const result = await addSuccessor(getDb(), practitioner.orgId, roleId, personId, { readiness, note });
  if (result !== "ok") return SUCCESSOR_REFUSED[result];
  revalidatePath(rolePath(roleId));
  revalidatePath(PATH);
  return { message: "Successor added." };
}

export async function updateSuccessorAction(roleId: string, successorId: string, _prev: SuccessorState, form: FormData): Promise<SuccessorState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(roleId) || !isUuid(successorId)) return SUCCESSOR_REFUSED["not-found"];
  const readiness = readReadiness(form.get("readiness"));
  const note = String(form.get("note") ?? "");
  if (!readiness) return { fieldErrors: { readiness: "Choose how ready they are." } };
  const result = await updateSuccessor(getDb(), practitioner.orgId, successorId, { readiness, note });
  if (result !== "ok") return SUCCESSOR_REFUSED[result === "holder" || result === "duplicate" ? "not-found" : result];
  revalidatePath(rolePath(roleId));
  revalidatePath(PATH);
  return { message: "Saved." };
}

export async function removeSuccessorAction(successorId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(successorId)) return { error: "This successor was already removed." };
  const roleId = await removeSuccessor(getDb(), practitioner.orgId, successorId);
  if (!roleId) return { error: "This successor was already removed." };
  revalidatePath(rolePath(roleId));
  revalidatePath(PATH);
  return {};
}
