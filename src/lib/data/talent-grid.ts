/**
 * The 9-box grid and review report (Release 4 task 11). Built from the agreed
 * placements of one review; practitioners and owners only. Movement compares
 * with the review this one started from, and only if that review is closed
 * and in the same organization. Notes are left out unless the caller asks for
 * them (the report's "Include notes" switch), so a printed report carries none
 * by default.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { devPlan, person, talentPlacement, talentReview } from "@/db/schema";
import { type Box, type BoxNumber, BOXES, boxOf, type Movement, movementOf } from "@/lib/reviews/boxes";
import { createPlan } from "./dev-plans";
import { getReview } from "./talent-reviews";

export type GridPerson = {
  personId: string;
  person: string;
  team: string | null;
  box: BoxNumber;
  /** Null when there's no closed earlier review to compare with. */
  movement: Movement | null;
  previousBox: BoxNumber | null;
  /** Only when notes were asked for. */
  note?: string;
  planId: string | null;
};

export type Grid = {
  id: string;
  name: string;
  reviewOn: string;
  status: "open" | "closed";
  /** The closed review movement is measured against, if any. */
  comparedWith: { id: string; name: string } | null;
  teams: { id: string; name: string }[];
  team: { id: string; name: string } | null;
  boxes: { box: Box; people: GridPerson[] }[];
  notPlaced: { personId: string; person: string; team: string | null }[];
  movement: Record<Movement, number> | null;
  placed: number;
};

/** Agreed placements of a closed review in this organization, by person. */
async function closedPlacements(db: Db, orgId: string, reviewId: string | null) {
  if (!reviewId) return null;
  const [row] = await db
    .select({ id: talentReview.id, name: talentReview.name })
    .from(talentReview)
    .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId), eq(talentReview.status, "closed")));
  if (!row) return null;
  const rows = await db
    .select({ personId: talentPlacement.personId, performance: talentPlacement.performance, potential: talentPlacement.potential })
    .from(talentPlacement)
    .where(eq(talentPlacement.reviewId, row.id));
  return { review: row, boxes: new Map(rows.map((r) => [r.personId, boxOf(r)])) };
}

async function openPlans(db: Db, orgId: string, personIds: string[]) {
  if (!personIds.length) return new Map<string, string>();
  const rows = await db
    .select({ id: devPlan.id, personId: devPlan.personId })
    .from(devPlan)
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.status, "open"), inArray(devPlan.personId, personIds)))
    .orderBy(desc(devPlan.createdAt));
  const out = new Map<string, string>();
  for (const r of rows) if (!out.has(r.personId)) out.set(r.personId, r.id);
  return out;
}

export async function getGrid(db: Db, orgId: string, reviewId: string, opts: { teamId?: string | null; notes: boolean }): Promise<Grid | null> {
  const review = await getReview(db, orgId, reviewId);
  if (!review) return null;
  const [previousRow] = await db
    .select({ previousReviewId: talentReview.previousReviewId })
    .from(talentReview)
    .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)));
  const before = await closedPlacements(db, orgId, previousRow?.previousReviewId ?? null);
  const team = review.teams.find((t) => t.id === opts.teamId) ?? null;
  const shown = team ? review.placements.filter((p) => p.team === team.name) : review.placements;
  const plans = await openPlans(db, orgId, shown.map((p) => p.personId));

  const people: GridPerson[] = [];
  const notPlaced: Grid["notPlaced"] = [];
  for (const p of shown) {
    const box = boxOf(p);
    if (!box) {
      notPlaced.push({ personId: p.personId, person: p.person, team: p.team });
      continue;
    }
    const previous = before ? (before.boxes.get(p.personId) ?? null) : null;
    people.push({
      personId: p.personId,
      person: p.person,
      team: p.team,
      box: box.box,
      movement: before ? movementOf(previous, box) : null,
      previousBox: previous?.box ?? null,
      ...(opts.notes ? { note: p.note } : {}),
      planId: plans.get(p.personId) ?? null,
    });
  }
  const movement = before
    ? people.reduce<Record<Movement, number>>(
        (acc, p) => ({ ...acc, [p.movement as Movement]: acc[p.movement as Movement] + 1 }),
        { up: 0, down: 0, same: 0, mixed: 0, new: 0 },
      )
    : null;
  return {
    id: review.id,
    name: review.name,
    reviewOn: review.reviewOn,
    status: review.status,
    comparedWith: before?.review ?? null,
    teams: review.teams,
    team,
    boxes: BOXES.map((box) => ({ box, people: people.filter((p) => p.box === box.box) })),
    notPlaced,
    movement,
    placed: people.length,
  };
}

/** The box of one person's agreed placement in a review of this organization, or null. */
async function placedBox(db: Db, orgId: string, reviewId: string, personId: string): Promise<Box | null | "not-found"> {
  const [row] = await db
    .select({ performance: talentPlacement.performance, potential: talentPlacement.potential })
    .from(talentPlacement)
    .innerJoin(talentReview, and(eq(talentReview.id, talentPlacement.reviewId), eq(talentReview.orgId, orgId)))
    .innerJoin(person, and(eq(person.id, talentPlacement.personId), eq(person.orgId, orgId)))
    .where(and(eq(talentPlacement.reviewId, reviewId), eq(talentPlacement.personId, personId)));
  return row ? boxOf(row) : "not-found";
}

/**
 * Start from a box's suggested next step: the person's open development plan,
 * or a new one. The box comes from the agreed placement, never the browser,
 * and isn't put in the link.
 */
export async function planForNextStep(
  db: Db,
  orgId: string,
  reviewId: string,
  personId: string,
): Promise<{ ok: true; planId: string } | { ok: false; reason: "not-found" | "not-placed" }> {
  const box = await placedBox(db, orgId, reviewId, personId);
  if (box === "not-found") return { ok: false, reason: "not-found" };
  if (!box) return { ok: false, reason: "not-placed" };
  const existing = (await openPlans(db, orgId, [personId])).get(personId);
  const planId = existing ?? (await createPlan(db, orgId, personId, { title: "Development plan", reviewOn: null }));
  if (!planId) return { ok: false, reason: "not-found" };
  return { ok: true, planId };
}

/**
 * For the plan page: the suggested next step for this person from a review,
 * shown beside the goal form as a read-only hint. It's never put into the
 * goal: each step names its box, and goals can be seen by the person and
 * their manager.
 */
export async function nextStepHint(db: Db, orgId: string, reviewId: string, personId: string): Promise<{ review: string; box: Box } | null> {
  const box = await placedBox(db, orgId, reviewId, personId);
  if (!box || box === "not-found") return null;
  const [row] = await db.select({ name: talentReview.name }).from(talentReview).where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)));
  return row ? { review: row.name, box } : null;
}
