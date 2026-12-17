/**
 * Calibration meetings (Release 4): the practitioner runs an open talent
 * review on a shared screen, moves people with a required one-line reason,
 * and every move is logged (who moved whom, from where to where, why). The
 * log stays with the review; only practitioners and owners see it.
 *
 * A spread check compares how people fall across low, medium and high with
 * the organization's guide, as information only: nothing forces a
 * distribution, and it never blocks closing a review.
 *
 * Managers in the meeting see only their own teams unless the practitioner
 * turns on the shared view for that review (see getManagerReview).
 */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { calibrationMove, organization, person, type SpreadGuide, talentPlacement, talentReview } from "@/db/schema";
import { personLabel } from "./pseudonyms";
import { LEVELS, type Level } from "./talent-reviews";

export const REASON_MAX = 200;

export type MoveInput = { performance: Level; potential: Level; reason: string };
export type MoveResult = "ok" | "not-found" | "closed" | "reason" | "unchanged";

/** Move one person in an open review. The reason is required and the move is logged in the same transaction. */
export async function moveInCalibration(
  db: Db,
  orgId: string,
  actor: { userId: string | null; email: string },
  reviewId: string,
  personId: string,
  input: MoveInput,
): Promise<MoveResult> {
  const reason = input.reason.trim();
  if (!reason || reason.length > REASON_MAX) return "reason";
  return db.transaction(async (tx) => {
    const [review] = await tx
      .select({ status: talentReview.status })
      .from(talentReview)
      .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)))
      .for("update");
    if (!review) return "not-found";
    if (review.status === "closed") return "closed";
    const [row] = await tx
      .select({ id: talentPlacement.id, performance: talentPlacement.performance, potential: talentPlacement.potential })
      .from(talentPlacement)
      .innerJoin(person, and(eq(person.id, talentPlacement.personId), eq(person.orgId, orgId)))
      .where(and(eq(talentPlacement.reviewId, reviewId), eq(talentPlacement.personId, personId)))
      .for("update", { of: talentPlacement });
    if (!row) return "not-found";
    if (row.performance === input.performance && row.potential === input.potential) return "unchanged";
    await tx
      .update(talentPlacement)
      .set({ performance: input.performance, potential: input.potential, updatedAt: new Date() })
      .where(eq(talentPlacement.id, row.id));
    await tx.insert(calibrationMove).values({
      reviewId,
      personId,
      movedBy: actor.userId,
      movedByEmail: actor.email,
      fromPerformance: row.performance,
      fromPotential: row.potential,
      toPerformance: input.performance,
      toPotential: input.potential,
      reason,
    });
    return "ok";
  });
}

/** The calibration log of a review, newest first. Practitioners and owners only. */
export async function listMoves(db: Db, orgId: string, reviewId: string) {
  return db
    .select({
      id: calibrationMove.id,
      person: personLabel,
      by: calibrationMove.movedByEmail,
      fromPerformance: calibrationMove.fromPerformance,
      fromPotential: calibrationMove.fromPotential,
      toPerformance: calibrationMove.toPerformance,
      toPotential: calibrationMove.toPotential,
      reason: calibrationMove.reason,
      at: calibrationMove.createdAt,
    })
    .from(calibrationMove)
    .innerJoin(talentReview, and(eq(talentReview.id, calibrationMove.reviewId), eq(talentReview.orgId, orgId)))
    .innerJoin(person, and(eq(person.id, calibrationMove.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, person.orgId))
    .where(eq(calibrationMove.reviewId, reviewId))
    .orderBy(desc(calibrationMove.createdAt));
}

/** Turn the shared view on or off for an open review. Closing a review turns it off. */
export async function setSharedView(db: Db, orgId: string, reviewId: string, on: boolean): Promise<"ok" | "not-found" | "closed"> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: talentReview.status })
      .from(talentReview)
      .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)))
      .for("update");
    if (!row) return "not-found";
    if (row.status === "closed") return "closed";
    await tx
      .update(talentReview)
      .set({ sharedView: on })
      .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)));
    return "ok";
  });
}

// --- Spread check ----------------------------------------------------------------

export const DEFAULT_GUIDE: SpreadGuide = { low: 20, medium: 60, high: 20 };

/** A guide must be three whole percentages that add up to 100. */
export function readGuide(raw: Partial<Record<Level, unknown>>): SpreadGuide | null {
  const out = {} as SpreadGuide;
  for (const l of LEVELS) {
    const text = String(raw[l] ?? "").trim();
    if (!/^\d{1,3}$/.test(text)) return null;
    out[l] = Number(text);
  }
  return out.low + out.medium + out.high === 100 ? out : null;
}

export async function getSpreadGuide(db: Db, orgId: string): Promise<SpreadGuide | null> {
  const [row] = await db.select({ guide: organization.talentSpreadGuide }).from(organization).where(eq(organization.id, orgId));
  return row?.guide ?? null;
}

export async function saveSpreadGuide(db: Db, orgId: string, guide: SpreadGuide | null) {
  await db.update(organization).set({ talentSpreadGuide: guide }).where(eq(organization.id, orgId));
}

export type SpreadRow = { level: Level; count: number; percent: number; guide: number | null };
export type Spread = { placed: number; performance: SpreadRow[]; potential: SpreadRow[] };

/** How placed people fall across low, medium and high, beside the guide. Information only. */
export function spreadOf(placements: { performance: Level | null; potential: Level | null }[], guide: SpreadGuide | null): Spread {
  const placed = placements.filter((p) => p.performance && p.potential);
  const rows = (axis: "performance" | "potential"): SpreadRow[] =>
    LEVELS.map((level) => {
      const n = placed.filter((p) => p[axis] === level).length;
      return { level, count: n, percent: placed.length ? Math.round((n / placed.length) * 100) : 0, guide: guide ? guide[level] : null };
    });
  return { placed: placed.length, performance: rows("performance"), potential: rows("potential") };
}

/** Calibration moves about one person, for their data download (who moved them, and the time, stay out: date only). */
export async function movesForExport(db: Db, orgId: string, personId: string) {
  const rows = await db
    .select({
      review: talentReview.name,
      from: { performance: calibrationMove.fromPerformance, potential: calibrationMove.fromPotential },
      to: { performance: calibrationMove.toPerformance, potential: calibrationMove.toPotential },
      reason: calibrationMove.reason,
      at: calibrationMove.createdAt,
    })
    .from(calibrationMove)
    .innerJoin(talentReview, and(eq(talentReview.id, calibrationMove.reviewId), eq(talentReview.orgId, orgId)))
    .where(eq(calibrationMove.personId, personId))
    .orderBy(calibrationMove.createdAt);
  return rows.map(({ at, ...r }) => ({ ...r, date: at.toISOString().slice(0, 10) }));
}
