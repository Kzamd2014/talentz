/**
 * The sponsor and risk checks of a change. Every function takes the
 * practitioner's organization id and only reads or changes that
 * organization's rows. The answers are the practitioner's own judgment, picked
 * from fixed choices; they are never joined to invites, responses or people.
 * Practitioners only: not for managers, share links or the change report.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { change, changeCheck } from "@/db/schema";
import { overallSize, sizeWord } from "@/lib/affected/validate";
import { overlapping } from "@/lib/changes/load";
import type { CheckAnswers, CheckKind } from "@/lib/checks/questions";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { listImpacts } from "./change-impacts";
import { loadChanges } from "./change-load";

export type SavedCheck = { answers: CheckAnswers; checkedOn: string; previous: { on: string; answers: CheckAnswers } | null };

/** The checks filled in so far. Empty when none are, or when the change isn't the organization's. */
export async function readChecks(db: Db, orgId: string, changeId: string): Promise<Partial<Record<CheckKind, SavedCheck>>> {
  const rows = await db
    .select({ kind: changeCheck.kind, answers: changeCheck.answers, checkedOn: changeCheck.checkedOn, previous: changeCheck.previous })
    .from(changeCheck)
    .where(and(eq(changeCheck.orgId, orgId), eq(changeCheck.changeId, changeId)));
  return Object.fromEntries(rows.map(({ kind, ...check }) => [kind, check]));
}

/**
 * Save a check. Filling it in again on a later day keeps the earlier answers
 * as `previous`; on the same day it only corrects them. False when the change
 * isn't the organization's.
 */
export async function saveCheck(db: Db, orgId: string, changeId: string, kind: CheckKind, answers: CheckAnswers, today = isoDay(new Date())): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [owned] = await tx
      .select({ id: change.id })
      .from(change)
      .where(and(eq(change.orgId, orgId), eq(change.id, changeId)))
      .for("update");
    if (!owned) return false;
    const [last] = await tx
      .select()
      .from(changeCheck)
      .where(and(eq(changeCheck.changeId, changeId), eq(changeCheck.kind, kind)));
    if (!last) await tx.insert(changeCheck).values({ orgId, changeId, kind, answers, checkedOn: today });
    else
      await tx
        .update(changeCheck)
        .set({ answers, checkedOn: today, ...(last.checkedOn === today ? {} : { previous: { on: last.checkedOn, answers: last.answers } }) })
        .where(eq(changeCheck.id, last.id));
    return true;
  });
}

export type RiskFacts = {
  /** How many groups are on "Who is affected", and the biggest size among them. */
  affected: { groups: number; biggest: string } | null;
  /** Other changes running at the same time for some of the same groups. */
  overlaps: ReturnType<typeof overlapping>;
};

/** What Talentz already knows that helps answer the risk check. Shown beside the questions, never filled in for the practitioner. */
export async function riskFacts(db: Db, orgId: string, changeId: string, now = new Date()): Promise<RiskFacts> {
  const [affected, changes] = await Promise.all([listImpacts(db, orgId, changeId), loadChanges(db, orgId)]);
  const impacts = affected?.impacts ?? [];
  return {
    affected: impacts.length ? { groups: impacts.length, biggest: sizeWord(Math.max(...impacts.map((i) => overallSize(i.sizes)))) } : null,
    overlaps: overlapping(changeId, changes, isoDay(now)),
  };
}
