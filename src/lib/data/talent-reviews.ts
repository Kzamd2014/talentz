/**
 * Talent reviews (Release 4): practitioners place people on performance and
 * potential (low, medium or high) with an optional short note; managers of
 * the covered teams propose placements for their own people. Closing a review
 * locks it as a record, and the next review can start from its placements.
 *
 * Named on purpose: placements are about people on the people list, and
 * nothing here reads survey or 360 answers. Names are codes in pseudonymous
 * mode (personLabel). Managers see a person only while that person is on one
 * of the manager's own teams and that team is in the review, checked on every
 * read and inside each write.
 */
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { saveBenchSnapshot } from "./impact";
import { managerTeam, organization, person, talentPlacement, talentReview, talentReviewTeam, team } from "@/db/schema";
import { personLabel } from "./pseudonyms";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const LEVELS = ["low", "medium", "high"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABELS: Record<Level, string> = { low: "Low", medium: "Medium", high: "High" };
export const REVIEW_NAME_MAX = 120;
export const NOTE_MAX = 500;

export const readLevel = (v: unknown): Level | null => (typeof v === "string" && (LEVELS as readonly string[]).includes(v) ? (v as Level) : null);

export type PlacementInput = { performance: Level | null; potential: Level | null; note: string };

// --- Practitioners -----------------------------------------------------------

export async function listReviews(db: Db, orgId: string) {
  return db
    .select({
      id: talentReview.id,
      name: talentReview.name,
      reviewOn: talentReview.reviewOn,
      status: talentReview.status,
      people: count(talentPlacement.id),
    })
    .from(talentReview)
    .leftJoin(talentPlacement, eq(talentPlacement.reviewId, talentReview.id))
    .where(eq(talentReview.orgId, orgId))
    .groupBy(talentReview.id)
    .orderBy(desc(talentReview.reviewOn), desc(talentReview.createdAt));
}

export type CreateReviewInput = { name: string; reviewOn: string; teamIds: string[]; fromReviewId: string | null };
export type CreateReviewResult = { ok: true; id: string } | { ok: false; reason: "name" | "date" | "teams" | "from" };

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/**
 * Open a review for the people now on the chosen teams. Starting from a
 * closed review copies its agreed placements (not notes or proposals) as the
 * starting point, so movement can be shown.
 */
export async function createReview(db: Db, orgId: string, input: CreateReviewInput): Promise<CreateReviewResult> {
  const name = input.name.trim();
  if (!name || name.length > REVIEW_NAME_MAX) return { ok: false, reason: "name" };
  if (!isDate(input.reviewOn)) return { ok: false, reason: "date" };
  const teamIds = [...new Set(input.teamIds)];
  if (!teamIds.length) return { ok: false, reason: "teams" };
  return db.transaction(async (tx) => {
    const teams = await tx.select({ id: team.id }).from(team).where(and(eq(team.orgId, orgId), inArray(team.id, teamIds)));
    if (teams.length !== teamIds.length) return { ok: false, reason: "teams" } as const;
    let previous: Map<string, { performance: Level | null; potential: Level | null }> | null = null;
    if (input.fromReviewId) {
      const [from] = await tx
        .select({ id: talentReview.id })
        .from(talentReview)
        .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, input.fromReviewId), eq(talentReview.status, "closed")));
      if (!from) return { ok: false, reason: "from" } as const;
      const rows = await tx
        .select({ personId: talentPlacement.personId, performance: talentPlacement.performance, potential: talentPlacement.potential })
        .from(talentPlacement)
        .where(eq(talentPlacement.reviewId, from.id));
      previous = new Map(rows.map((r) => [r.personId, r]));
    }
    const [created] = await tx
      .insert(talentReview)
      .values({ orgId, name, reviewOn: input.reviewOn, previousReviewId: input.fromReviewId })
      .returning({ id: talentReview.id });
    await tx.insert(talentReviewTeam).values(teamIds.map((teamId) => ({ reviewId: created.id, teamId })));
    const people = await tx
      .select({ id: person.id, teamId: person.teamId })
      .from(person)
      .where(and(eq(person.orgId, orgId), inArray(person.teamId, teamIds)));
    if (people.length) {
      await tx.insert(talentPlacement).values(
        people.map((p) => ({
          reviewId: created.id,
          personId: p.id,
          teamId: p.teamId,
          performance: previous?.get(p.id)?.performance ?? null,
          potential: previous?.get(p.id)?.potential ?? null,
        })),
      );
    }
    return { ok: true, id: created.id } as const;
  });
}

export type Placement = {
  personId: string;
  person: string;
  team: string | null;
  performance: Level | null;
  potential: Level | null;
  note: string;
  proposal: { performance: Level | null; potential: Level | null; note: string; at: Date } | null;
  /** The agreed placement in the review this one started from. */
  previous: { performance: Level | null; potential: Level | null } | null;
};

export type Review = {
  id: string;
  name: string;
  reviewOn: string;
  status: "open" | "closed";
  /** Calibration: managers see everyone in the review. */
  sharedView: boolean;
  closedAt: Date | null;
  previous: { id: string; name: string } | null;
  teams: { id: string; name: string }[];
  placements: Placement[];
};

async function reviewRow(db: Db | Tx, orgId: string, reviewId: string) {
  const [row] = await db
    .select({
      id: talentReview.id,
      name: talentReview.name,
      reviewOn: talentReview.reviewOn,
      status: talentReview.status,
      closedAt: talentReview.closedAt,
      sharedView: talentReview.sharedView,
      previousReviewId: talentReview.previousReviewId,
    })
    .from(talentReview)
    .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)));
  return row ?? null;
}

/**
 * Rows of a review. For a manager (`forManager`): only the given people, only
 * the proposal that manager made, the agreed note only while the person is
 * still on the team they were on when placed, and no earlier placements, so
 * nothing written about someone on another manager's team ever shows.
 */
async function placements(
  db: Db,
  orgId: string,
  reviewId: string,
  previousReviewId: string | null,
  personIds?: string[],
  forManager?: string,
): Promise<Placement[]> {
  if (personIds && !personIds.length) return [];
  const rows = await db
    .select({
      personId: talentPlacement.personId,
      person: personLabel,
      team: team.name,
      performance: talentPlacement.performance,
      potential: talentPlacement.potential,
      note: talentPlacement.note,
      proposedPerformance: talentPlacement.proposedPerformance,
      proposedPotential: talentPlacement.proposedPotential,
      proposedNote: talentPlacement.proposedNote,
      proposedAt: talentPlacement.proposedAt,
      proposedBy: talentPlacement.proposedBy,
      sameTeam: sql<boolean>`${talentPlacement.teamId} is not distinct from ${person.teamId}`,
    })
    .from(talentPlacement)
    .innerJoin(person, and(eq(person.id, talentPlacement.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, talentPlacement.teamId), eq(team.orgId, orgId)))
    .where(and(eq(talentPlacement.reviewId, reviewId), personIds ? inArray(talentPlacement.personId, personIds) : undefined))
    .orderBy(asc(team.name), asc(personLabel));
  const before = previousReviewId && !forManager
    ? new Map(
        (
          await db
            .select({ personId: talentPlacement.personId, performance: talentPlacement.performance, potential: talentPlacement.potential })
            .from(talentPlacement)
            .where(eq(talentPlacement.reviewId, previousReviewId))
        ).map((r) => [r.personId, { performance: r.performance, potential: r.potential }]),
      )
    : new Map();
  return rows.map((r) => ({
    personId: r.personId,
    person: r.person,
    team: forManager && !r.sameTeam ? null : r.team,
    performance: r.performance,
    potential: r.potential,
    note: forManager && !r.sameTeam ? "" : r.note,
    proposal: r.proposedAt && (!forManager || r.proposedBy === forManager)
      ? { performance: r.proposedPerformance, potential: r.proposedPotential, note: r.proposedNote, at: r.proposedAt }
      : null,
    previous: before.get(r.personId) ?? null,
  }));
}

async function reviewTeams(db: Db | Tx, orgId: string, reviewId: string) {
  return db
    .select({ id: team.id, name: team.name })
    .from(talentReviewTeam)
    .innerJoin(team, and(eq(team.id, talentReviewTeam.teamId), eq(team.orgId, orgId)))
    .where(eq(talentReviewTeam.reviewId, reviewId))
    .orderBy(asc(team.name));
}

async function previousOf(db: Db, orgId: string, id: string | null) {
  if (!id) return null;
  const row = await reviewRow(db, orgId, id);
  return row ? { id: row.id, name: row.name } : null;
}

export async function getReview(db: Db, orgId: string, reviewId: string): Promise<Review | null> {
  const row = await reviewRow(db, orgId, reviewId);
  if (!row) return null;
  const [teams, list, previous] = await Promise.all([
    reviewTeams(db, orgId, reviewId),
    placements(db, orgId, reviewId, row.previousReviewId),
    previousOf(db, orgId, row.previousReviewId),
  ]);
  return {
    id: row.id,
    name: row.name,
    reviewOn: row.reviewOn,
    status: row.status,
    sharedView: row.sharedView,
    closedAt: row.closedAt,
    previous,
    teams,
    placements: list,
  };
}

export type ReviewChange = "ok" | "not-found" | "closed";

/** Lock an open review in this organization for a write. */
async function openForWrite(tx: Tx, orgId: string, reviewId: string): Promise<ReviewChange> {
  const [row] = await tx
    .select({ status: talentReview.status })
    .from(talentReview)
    .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)))
    .for("update");
  if (!row) return "not-found";
  return row.status === "closed" ? "closed" : "ok";
}

const cleanNote = (s: string) => s.trim().slice(0, NOTE_MAX);

/** Set the agreed placement for one person in an open review. */
export async function savePlacement(db: Db, orgId: string, reviewId: string, personId: string, input: PlacementInput): Promise<ReviewChange> {
  return db.transaction(async (tx) => {
    const state = await openForWrite(tx, orgId, reviewId);
    if (state !== "ok") return state;
    const updated = await tx
      .update(talentPlacement)
      .set({ performance: input.performance, potential: input.potential, note: cleanNote(input.note), updatedAt: new Date() })
      .where(and(eq(talentPlacement.reviewId, reviewId), eq(talentPlacement.personId, personId)))
      .returning({ id: talentPlacement.id });
    return updated.length ? "ok" : "not-found";
  });
}

/** Take the manager's proposal as the agreed placement (its note too, if the practitioner has none). */
export async function acceptProposal(db: Db, orgId: string, reviewId: string, personId: string): Promise<ReviewChange> {
  return db.transaction(async (tx) => {
    const state = await openForWrite(tx, orgId, reviewId);
    if (state !== "ok") return state;
    const updated = await tx
      .update(talentPlacement)
      .set({
        performance: sql`${talentPlacement.proposedPerformance}`,
        potential: sql`${talentPlacement.proposedPotential}`,
        note: sql`case when ${talentPlacement.note} = '' then ${talentPlacement.proposedNote} else ${talentPlacement.note} end`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(talentPlacement.reviewId, reviewId), eq(talentPlacement.personId, personId), sql`${talentPlacement.proposedAt} is not null`),
      )
      .returning({ id: talentPlacement.id });
    return updated.length ? "ok" : "not-found";
  });
}

/** Add people who joined the review's teams since it opened. Returns how many. */
export async function addJoiners(db: Db, orgId: string, reviewId: string): Promise<{ state: ReviewChange; added: number }> {
  return db.transaction(async (tx) => {
    const state = await openForWrite(tx, orgId, reviewId);
    if (state !== "ok") return { state, added: 0 };
    const teamIds = (await reviewTeams(tx, orgId, reviewId)).map((t) => t.id);
    if (!teamIds.length) return { state, added: 0 };
    const people = await tx
      .select({ id: person.id, teamId: person.teamId })
      .from(person)
      .where(and(eq(person.orgId, orgId), inArray(person.teamId, teamIds)));
    if (!people.length) return { state, added: 0 };
    const added = await tx
      .insert(talentPlacement)
      .values(people.map((p) => ({ reviewId, personId: p.id, teamId: p.teamId })))
      .onConflictDoNothing({ target: [talentPlacement.reviewId, talentPlacement.personId] })
      .returning({ id: talentPlacement.id });
    return { state, added: added.length };
  });
}

/** Close an open review: it becomes a locked record. */
export async function closeReview(db: Db, orgId: string, reviewId: string, now = new Date()): Promise<ReviewChange> {
  const result = await db.transaction(async (tx) => {
    const state = await openForWrite(tx, orgId, reviewId);
    if (state !== "ok") return state;
    await tx.update(talentReview).set({ status: "closed", closedAt: now, sharedView: false }).where(eq(talentReview.id, reviewId));
    return "ok" as const;
  });
  // Bench strength over time for the impact dashboard. Never stops the close.
  if (result === "ok") {
    try {
      await saveBenchSnapshot(db, orgId, now);
    } catch (error) {
      console.error("Bench snapshot failed", error instanceof Error ? error.message : error);
    }
  }
  return result;
}

/** Closed reviews in this organization, newest first, to start a new review from. */
export async function listClosedReviews(db: Db, orgId: string) {
  return db
    .select({ id: talentReview.id, name: talentReview.name, reviewOn: talentReview.reviewOn })
    .from(talentReview)
    .where(and(eq(talentReview.orgId, orgId), eq(talentReview.status, "closed")))
    .orderBy(desc(talentReview.closedAt));
}

/** A review's name, for the activity record. */
export async function reviewName(db: Db, orgId: string, reviewId: string): Promise<string | null> {
  return (await reviewRow(db, orgId, reviewId))?.name ?? null;
}

// --- Managers ----------------------------------------------------------------

/** People in this review that the manager may see now: on one of their teams, and that team is in the review. */
async function visiblePeople(db: Db | Tx, orgId: string, userId: string, reviewId: string): Promise<string[]> {
  const rows = await db
    .select({ id: person.id })
    .from(talentPlacement)
    .innerJoin(person, and(eq(person.id, talentPlacement.personId), eq(person.orgId, orgId)))
    .innerJoin(talentReview, and(eq(talentReview.id, talentPlacement.reviewId), eq(talentReview.orgId, orgId)))
    .innerJoin(talentReviewTeam, and(eq(talentReviewTeam.reviewId, talentReview.id), eq(talentReviewTeam.teamId, person.teamId)))
    .innerJoin(managerTeam, and(eq(managerTeam.teamId, person.teamId), eq(managerTeam.userId, userId)))
    .where(eq(talentPlacement.reviewId, reviewId));
  return rows.map((r) => r.id);
}

/** Reviews that cover one of the manager's teams, with how many of their people are in each. */
export async function listManagerReviews(db: Db, orgId: string, userId: string) {
  const rows = await db
    .select({
      id: talentReview.id,
      name: talentReview.name,
      reviewOn: talentReview.reviewOn,
      status: talentReview.status,
      people: count(talentPlacement.id),
    })
    .from(talentReview)
    .innerJoin(talentPlacement, eq(talentPlacement.reviewId, talentReview.id))
    .innerJoin(person, and(eq(person.id, talentPlacement.personId), eq(person.orgId, orgId)))
    .innerJoin(talentReviewTeam, and(eq(talentReviewTeam.reviewId, talentReview.id), eq(talentReviewTeam.teamId, person.teamId)))
    .innerJoin(managerTeam, and(eq(managerTeam.teamId, person.teamId), eq(managerTeam.userId, userId)))
    .where(eq(talentReview.orgId, orgId))
    .groupBy(talentReview.id)
    .orderBy(desc(talentReview.reviewOn));
  return rows;
}

/**
 * A manager's view: no earlier placements, and proposals only their own.
 * `own` marks their own people; others show only in a calibration meeting's
 * shared view, with their agreed placement and team and nothing else.
 */
export type ManagerReview = Omit<Review, "teams" | "previous" | "closedAt" | "placements" | "sharedView"> & {
  shared: boolean;
  /** The organization lets managers propose placements. */
  canPropose: boolean;
  placements: (Placement & { own: boolean })[];
};

/** A review as a manager sees it: only their own people, or null if none. */
export async function getManagerReview(db: Db, orgId: string, userId: string, reviewId: string): Promise<ManagerReview | null> {
  const row = await reviewRow(db, orgId, reviewId);
  if (!row) return null;
  const ids = await visiblePeople(db, orgId, userId, reviewId);
  if (!ids.length) return null;
  const shared = row.sharedView && row.status === "open";
  const own = new Set(ids);
  const list = (await placements(db, orgId, reviewId, null, shared ? undefined : ids, userId))
    .map((p) => (own.has(p.personId) ? { ...p, own: true } : { ...p, note: "", proposal: null, own: false }))
    // Sort by the team shown, not the placement team, so a hidden team can't be read from the order.
    .sort((a, b) => (a.team === null ? 1 : 0) - (b.team === null ? 1 : 0) || (a.team ?? "").localeCompare(b.team ?? "") || a.person.localeCompare(b.person));
  const [org] = await db.select({ on: organization.managersCanPropose }).from(organization).where(eq(organization.id, orgId));
  return { id: row.id, name: row.name, reviewOn: row.reviewOn, status: row.status, shared, canPropose: Boolean(org?.on), placements: list };
}

/** A manager proposes a placement for one of their own people in an open review. */
export async function proposePlacement(
  db: Db,
  orgId: string,
  userId: string,
  reviewId: string,
  personId: string,
  input: PlacementInput,
  now = new Date(),
): Promise<ReviewChange | "off"> {
  return db.transaction(async (tx) => {
    const state = await openForWrite(tx, orgId, reviewId);
    if (state !== "ok") return state;
    const [org] = await tx.select({ on: organization.managersCanPropose }).from(organization).where(eq(organization.id, orgId));
    if (!org?.on) return "off";
    if (!(await visiblePeople(tx, orgId, userId, reviewId)).includes(personId)) return "not-found";
    const updated = await tx
      .update(talentPlacement)
      .set({
        proposedPerformance: input.performance,
        proposedPotential: input.potential,
        proposedNote: cleanNote(input.note),
        proposedBy: userId,
        proposedAt: now,
      })
      .where(and(eq(talentPlacement.reviewId, reviewId), eq(talentPlacement.personId, personId)))
      .returning({ id: talentPlacement.id });
    return updated.length ? "ok" : "not-found";
  });
}

// --- The person's download -----------------------------------------------------

/** Every placement about this person, for their data download. */
export async function placementsForExport(db: Db, orgId: string, personId: string) {
  const rows = await db
    .select({
      review: talentReview.name,
      reviewOn: talentReview.reviewOn,
      status: talentReview.status,
      performance: talentPlacement.performance,
      potential: talentPlacement.potential,
      note: talentPlacement.note,
      proposedPerformance: talentPlacement.proposedPerformance,
      proposedPotential: talentPlacement.proposedPotential,
      proposedNote: talentPlacement.proposedNote,
    })
    .from(talentPlacement)
    .innerJoin(talentReview, and(eq(talentReview.id, talentPlacement.reviewId), eq(talentReview.orgId, orgId)))
    .where(eq(talentPlacement.personId, personId))
    .orderBy(asc(talentReview.reviewOn));
  return rows.map((r) => ({
    review: r.review,
    date: r.reviewOn,
    status: r.status,
    performance: r.performance,
    potential: r.potential,
    note: r.note,
    managerProposal:
      r.proposedPerformance || r.proposedPotential || r.proposedNote
        ? { performance: r.proposedPerformance, potential: r.proposedPotential, note: r.proposedNote }
        : null,
  }));
}
