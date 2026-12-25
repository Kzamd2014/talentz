"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { applyDirectory, type DirectoryChoices, type DirectoryReview, reviewDirectory } from "@/lib/data/directory-people";
import type { ImportSummary } from "@/lib/data/people-import";
import { isDemo } from "@/lib/demo";
import { READ_PROBLEMS } from "@/lib/directory/messages";
import type { Department } from "@/lib/directory/rows";
import { MAX_IMPORT_ROWS } from "@/lib/people/csv";

const DEMO_OFF = "Connecting a staff directory is turned off in the demo.";
const RELOAD = "Something was missing from that request. Reload the page and try again.";
const MAX_DEPARTMENTS = 2000;

type Problem = { ok: false; error: string; reconnect: boolean };
export type ReviewState = Extract<DirectoryReview, { ok: true }> | (Problem & { departments?: Department[]; chosen?: string[] });
export type ApplyState = { ok: true; summary: ImportSummary } | (Problem & { changed: boolean });

const problem = (error: string, reconnect = false): Problem => ({ ok: false, error, reconnect });
const needsReconnect = (reason: string) => reason === "ended" || reason === "not-admin";
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Read the staff directory and show what would change. With departments, save that choice first. */
export async function reviewDirectoryAction(departments?: string[]): Promise<ReviewState> {
  const practitioner = await requirePractitioner();
  if (isDemo()) return problem(DEMO_OFF);
  if (practitioner.role !== "owner") return problem(ONLY_OWNERS);
  const asked = departments as unknown;
  if (asked !== undefined && !(Array.isArray(asked) && asked.length <= MAX_DEPARTMENTS && asked.every((d) => typeof d === "string" && d.length <= 256))) {
    return problem(RELOAD);
  }
  // Errors aren't passed on: they could repeat staff details.
  const review = await reviewDirectory(getDb(), practitioner.orgId, departments).catch(() => ({ ok: false, reason: "failed" }) as const);
  if (!review.ok) {
    if (review.reason !== "too-many") return problem(READ_PROBLEMS[review.reason], needsReconnect(review.reason));
    const error = `Those departments have ${review.people.toLocaleString("en")} people. Talentz can bring in up to ${MAX_IMPORT_ROWS.toLocaleString("en")}, so choose fewer departments.`;
    return { ...problem(error), departments: review.departments, chosen: review.chosen };
  }
  if (departments) {
    const n = review.chosen?.length ?? 0;
    await recordActivity(getDb(), practitioner, "directory_departments", { text: `${n} ${n === 1 ? "department" : "departments"}` });
  }
  return review;
}

/** Write the changes the owner ticked, if the directory and the list are still as the preview showed them. */
export async function applyDirectoryAction(choices: DirectoryChoices): Promise<ApplyState> {
  const practitioner = await requirePractitioner();
  const refused = (error: string, reconnect = false, changed = false) => ({ ...problem(error, reconnect), changed });
  if (isDemo()) return refused(DEMO_OFF);
  if (practitioner.role !== "owner") return refused(ONLY_OWNERS);
  if (typeof choices?.fingerprint !== "string") return refused(RELOAD);
  const links: unknown[] = Array.isArray(choices.managerLinks) ? choices.managerLinks : [];
  const result = await applyDirectory(getDb(), { orgId: practitioner.orgId, userId: practitioner.userId }, {
    fingerprint: choices.fingerprint,
    adds: choices.adds === true,
    changes: choices.changes === true,
    unclear: strings(choices.unclear),
    leavers: strings(choices.leavers),
    allLeavers: choices.allLeavers === true,
    managerLinks: links.flatMap((l) => {
      const { team, manager } = (l ?? {}) as { team?: unknown; manager?: unknown };
      return typeof team === "string" && typeof manager === "string" ? [{ team, manager }] : [];
    }),
  }).catch(() => ({ ok: false, reason: "not-saved" }) as const);
  if (!result.ok) {
    if (result.reason === "changed" || result.reason === "too-many") return refused(READ_PROBLEMS.changed, false, true);
    return refused(READ_PROBLEMS[result.reason], needsReconnect(result.reason));
  }
  const s = result.summary;
  await recordActivity(getDb(), practitioner, "directory_applied", {
    text: `${s.added} added, ${s.updated} updated, ${s.removed} removed, ${s.managersLinked} managers linked`,
  });
  revalidatePath("/dashboard/people");
  return { ok: true, summary: s };
}
