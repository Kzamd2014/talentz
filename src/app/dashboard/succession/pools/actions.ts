"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { readReadiness } from "@/lib/data/succession";
import { addMember, createPool, deletePool, type PoolInput, type PoolResult, removeMember, updateMember, updatePool } from "@/lib/data/talent-pools";
import { isUuid } from "@/lib/ids";
import { POOL_NAME_MAX, POOL_NOTE_MAX, POOL_PURPOSE_MAX, READY_AIM_MAX } from "@/lib/succession/pools";

const PATH = "/dashboard/succession/pools";
const poolPath = (id: string) => `${PATH}/${id}`;
const refresh = (id: string) => {
  revalidatePath(poolPath(id));
  revalidatePath(PATH);
};

export type PoolState = { error?: string; message?: string; fieldErrors?: { name?: string; purpose?: string; aim?: string } };

const AIM_ERROR = `Enter a whole number from 1 to ${READY_AIM_MAX}.`;

function readPool(form: FormData): PoolInput | PoolState {
  const name = String(form.get("name") ?? "").trim();
  const purpose = String(form.get("purpose") ?? "").trim();
  const aim = String(form.get("aim") ?? "").trim();
  const fieldErrors: PoolState["fieldErrors"] = {};
  if (!name) fieldErrors.name = 'Give the pool a name, for example "Future team leads".';
  else if (name.length > POOL_NAME_MAX) fieldErrors.name = `Use ${POOL_NAME_MAX} characters or fewer.`;
  if (purpose.length > POOL_PURPOSE_MAX) fieldErrors.purpose = `Use ${POOL_PURPOSE_MAX} characters or fewer.`;
  if (!/^\d{1,2}$/.test(aim) || Number(aim) < 1) fieldErrors.aim = AIM_ERROR;
  if (Object.keys(fieldErrors).length) return { fieldErrors };
  return { name, purpose, readyAim: Number(aim) };
}

const POOL_REFUSED: Record<Exclude<PoolResult, { ok: true }>["reason"], PoolState> = {
  name: { fieldErrors: { name: "Give the pool a name." } },
  purpose: { fieldErrors: { purpose: `Use ${POOL_PURPOSE_MAX} characters or fewer.` } },
  aim: { fieldErrors: { aim: AIM_ERROR } },
  "not-found": { error: "This pool no longer exists." },
};

export async function createPoolAction(_prev: PoolState, form: FormData): Promise<PoolState> {
  const practitioner = await requirePractitioner();
  const input = readPool(form);
  if (!("name" in input)) return input;
  const result = await createPool(getDb(), practitioner.orgId, input);
  if (!result.ok) return POOL_REFUSED[result.reason];
  revalidatePath(PATH);
  redirect(poolPath(result.id));
}

export async function updatePoolAction(poolId: string, _prev: PoolState, form: FormData): Promise<PoolState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(poolId)) return POOL_REFUSED["not-found"];
  const input = readPool(form);
  if (!("name" in input)) return input;
  const result = await updatePool(getDb(), practitioner.orgId, poolId, input);
  if (!result.ok) return POOL_REFUSED[result.reason];
  refresh(poolId);
  return { message: "Pool saved." };
}

export async function deletePoolAction(poolId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  if (!isUuid(poolId) || !(await deletePool(getDb(), practitioner.orgId, poolId))) return { error: "This pool no longer exists." };
  revalidatePath(PATH);
  redirect(PATH);
}

export type MemberState = { error?: string; message?: string; fieldErrors?: { person?: string; readiness?: string; note?: string } };

const MEMBER_REFUSED = {
  "not-found": { error: "This pool or person no longer exists." },
  duplicate: { fieldErrors: { person: "They're already in this pool." } },
  note: { fieldErrors: { note: `Keep the note to ${POOL_NOTE_MAX} characters.` } },
} as const;

export async function addMemberAction(poolId: string, _prev: MemberState, form: FormData): Promise<MemberState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(poolId)) return MEMBER_REFUSED["not-found"];
  const personId = String(form.get("person") ?? "");
  const readiness = readReadiness(form.get("readiness"));
  if (!isUuid(personId)) return { fieldErrors: { person: "Choose someone from the list." } };
  if (!readiness) return { fieldErrors: { readiness: "Choose how ready they are." } };
  const result = await addMember(getDb(), practitioner.orgId, poolId, personId, { readiness, note: String(form.get("note") ?? "") });
  if (result !== "ok") return MEMBER_REFUSED[result];
  refresh(poolId);
  return { message: "Added to the pool." };
}

export async function updateMemberAction(poolId: string, memberId: string, _prev: MemberState, form: FormData): Promise<MemberState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(poolId) || !isUuid(memberId)) return MEMBER_REFUSED["not-found"];
  const readiness = readReadiness(form.get("readiness"));
  if (!readiness) return { fieldErrors: { readiness: "Choose how ready they are." } };
  const result = await updateMember(getDb(), practitioner.orgId, memberId, { readiness, note: String(form.get("note") ?? "") });
  if (result !== "ok") return MEMBER_REFUSED[result];
  refresh(poolId);
  return { message: "Saved." };
}

export async function removeMemberAction(memberId: string): Promise<{ error?: string }> {
  const practitioner = await requirePractitioner();
  const poolId = isUuid(memberId) ? await removeMember(getDb(), practitioner.orgId, memberId) : null;
  if (!poolId) return { error: "This person was already taken out of the pool." };
  refresh(poolId);
  return {};
}
