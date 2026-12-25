"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { importRoles, planRoleImport, type RoleImport } from "@/lib/data/role-profiles";
import { readRolesFile, type RoleFileProblem } from "@/lib/roles/file";
import { ROLE_LIMITS } from "@/lib/roles/profiles";

export type RoleImportState = { ok: false; error: string } | { ok: true; result: RoleImport; problems: RoleFileProblem[] };

const TOO_MANY = { ok: false, error: `That would make more than ${ROLE_LIMITS.profiles} roles, so nothing was added. Import fewer, or delete some first.` } as const;

/** What the file would add. Changes nothing. */
export async function previewRolesAction(text: string): Promise<RoleImportState> {
  const practitioner = await requirePractitioner();
  const read = readRolesFile(text);
  if (!read.ok) return read;
  const result = await planRoleImport(getDb(), practitioner.orgId, read.roles);
  return result ? { ok: true, result, problems: read.problems } : TOO_MANY;
}

/** Read the file again and add its new roles. */
export async function importRolesAction(text: string): Promise<RoleImportState> {
  const practitioner = await requirePractitioner();
  const read = readRolesFile(text);
  if (!read.ok) return read;
  const result = await importRoles(getDb(), practitioner.orgId, read.roles);
  if (!result) return TOO_MANY;
  revalidatePath("/dashboard/roles", "layout");
  return { ok: true, result, problems: read.problems };
}
