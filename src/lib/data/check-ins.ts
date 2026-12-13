/**
 * Check-ins on development plans: the rhythm, the next date, and each
 * check-in with its note and updated levels. Org-scoped like
 * src/lib/data/dev-plans.ts, and like it never reads survey data.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { devCheckIn, devCheckInLevel, devGoal, devPlan } from "@/db/schema";
import { nextCheckIn, type Rhythm } from "@/lib/dev-plans/check-ins";
import type { CheckInInput } from "@/lib/dev-plans/validate";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type CheckInChange = { ok: true } | { ok: false; reason: "not-found" | "closed" | "goals-changed" };

/** Lock an open plan in this organization for the rest of the transaction. */
async function lockPlan(tx: Tx, orgId: string, planId: string) {
  const [row] = await tx
    .select({ status: devPlan.status, rhythm: devPlan.checkInRhythm, reviewOn: devPlan.reviewOn })
    .from(devPlan)
    .where(and(eq(devPlan.id, planId), eq(devPlan.orgId, orgId)))
    .for("update");
  return row ?? null;
}

async function latestHeldOn(tx: Tx, planId: string) {
  const [row] = await tx
    .select({ heldOn: devCheckIn.heldOn })
    .from(devCheckIn)
    .where(eq(devCheckIn.planId, planId))
    .orderBy(desc(devCheckIn.heldOn))
    .limit(1);
  return row?.heldOn ?? null;
}

/** Work out and store the next check-in date from the rhythm and the latest check-in. */
async function storeNext(tx: Tx, planId: string, rhythm: Rhythm, reviewOn: string | null, today: string) {
  const last = await latestHeldOn(tx, planId);
  const next = nextCheckIn({ rhythm, since: last ?? today, reviewOn, lastHeldOn: last });
  await tx.update(devPlan).set({ nextCheckInOn: next, updatedAt: new Date() }).where(eq(devPlan.id, planId));
  return next;
}

/** Choose how often check-ins happen. Reminders follow the new next date. */
export async function setCheckInRhythm(db: Db, orgId: string, planId: string, rhythm: Rhythm, today: string): Promise<CheckInChange> {
  return db.transaction(async (tx) => {
    const plan = await lockPlan(tx, orgId, planId);
    if (!plan) return { ok: false, reason: "not-found" } as const;
    if (plan.status === "closed") return { ok: false, reason: "closed" } as const;
    await tx.update(devPlan).set({ checkInRhythm: rhythm }).where(eq(devPlan.id, planId));
    await storeNext(tx, planId, rhythm, plan.reviewOn, today);
    return { ok: true } as const;
  });
}

/** After the review date changes: a plan whose check-ins follow it gets the new date. */
export async function followReviewDate(db: Db, orgId: string, planId: string, today: string) {
  await db.transaction(async (tx) => {
    const plan = await lockPlan(tx, orgId, planId);
    if (plan?.status === "open" && plan.rhythm === "review_date") await storeNext(tx, planId, plan.rhythm, plan.reviewOn, today);
  });
}

/**
 * Record a check-in with a level for every goal the plan has now. If the
 * goals changed since the form was shown, nothing is saved.
 */
export async function recordCheckIn(db: Db, orgId: string, planId: string, input: CheckInInput, today: string): Promise<CheckInChange> {
  return db.transaction(async (tx) => {
    const plan = await lockPlan(tx, orgId, planId);
    if (!plan) return { ok: false, reason: "not-found" } as const;
    if (plan.status === "closed") return { ok: false, reason: "closed" } as const;
    const goals = await tx.select({ id: devGoal.id }).from(devGoal).where(eq(devGoal.planId, planId));
    const sent = Object.keys(input.levels);
    if (goals.length !== sent.length || goals.some((g) => !(g.id in input.levels))) return { ok: false, reason: "goals-changed" } as const;
    const [row] = await tx.insert(devCheckIn).values({ planId, heldOn: input.heldOn, note: input.note }).returning({ id: devCheckIn.id });
    if (goals.length) {
      await tx.insert(devCheckInLevel).values(goals.map((g) => ({ checkInId: row.id, goalId: g.id, level: input.levels[g.id] })));
    }
    await storeNext(tx, planId, plan.rhythm, plan.reviewOn, today);
    return { ok: true } as const;
  });
}

/** Remove a check-in recorded by mistake. */
export async function deleteCheckIn(db: Db, orgId: string, planId: string, checkInId: string, today: string): Promise<CheckInChange> {
  return db.transaction(async (tx) => {
    const plan = await lockPlan(tx, orgId, planId);
    if (!plan) return { ok: false, reason: "not-found" } as const;
    if (plan.status === "closed") return { ok: false, reason: "closed" } as const;
    const deleted = await tx
      .delete(devCheckIn)
      .where(and(eq(devCheckIn.id, checkInId), eq(devCheckIn.planId, planId)))
      .returning({ id: devCheckIn.id });
    if (!deleted.length) return { ok: false, reason: "not-found" } as const;
    await storeNext(tx, planId, plan.rhythm, plan.reviewOn, today);
    return { ok: true } as const;
  });
}

export type CheckInView = { id: string; heldOn: string; note: string; levels: Record<string, number> };

/**
 * A plan's check-ins, oldest first, with the level for each goal. Callers
 * must already have checked that the plan is one they may read.
 */
export async function listCheckIns(db: Db, planId: string): Promise<CheckInView[]> {
  const rows = await db
    .select({ id: devCheckIn.id, heldOn: devCheckIn.heldOn, note: devCheckIn.note })
    .from(devCheckIn)
    .where(eq(devCheckIn.planId, planId))
    .orderBy(asc(devCheckIn.heldOn), asc(devCheckIn.createdAt));
  if (!rows.length) return [];
  const levels = await db
    .select()
    .from(devCheckInLevel)
    .where(
      inArray(
        devCheckInLevel.checkInId,
        rows.map((r) => r.id),
      ),
    );
  return rows.map((r) => ({
    ...r,
    levels: Object.fromEntries(levels.filter((l) => l.checkInId === r.id).map((l) => [l.goalId, l.level])),
  }));
}
