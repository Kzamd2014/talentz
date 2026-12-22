/**
 * The fairness check for a talent review (Release 5 task 9). For each
 * grouping (team, level, location and each optional fairness field), the
 * share of placed people in high-potential and high-performance boxes, and
 * the share named as a successor for a key role, for each group against
 * everyone else in the review. Information only: it never blocks or moves
 * anything.
 *
 * Practitioners and owners only, and only once the review is closed: live
 * figures in an open review would show, before and after one move, which
 * groups that one person is in (and the check is meant to be shown in
 * meetings with managers, who must never learn fairness values).
 *
 * Groups come from comparisonGroups in src/lib/privacy/floor.ts: a group
 * shows only with 5 or more placed people, smaller groups are combined into
 * "Other", which is itself none or 5 or more, and a grouping shows only with
 * at least two rows. A measure shows only with 5 or more people in it and 5
 * or more outside it (measureShown), or its rows would place the few people
 * in it. Names are never returned. Opening it is logged by review name only.
 */
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import {
  activity,
  keyRole,
  person,
  successor,
  talentPlacement,
  talentReview,
  team,
} from "@/db/schema";
import { comparisonGroups, measureShown } from "@/lib/privacy/floor";
import { type Actor, recordActivity } from "./activity";
import { fairnessValuesFor, listFairnessFields } from "./fairness-fields";

export const OTHER = "Other";
export const NOT_RECORDED = "Not recorded";
export const NO_TEAM = "No team";

export const MEASURES = [
  "highPotential",
  "highPerformance",
  "successors",
] as const;
export type Measure = (typeof MEASURES)[number];

/** Shares as whole percentages; null for a measure too few or too many people are in to break down. */
export type Shares = Record<Measure, number | null>;

export type FairnessRow = {
  group: string;
  /** True for the row that combines the groups too small to show on their own. */
  other: boolean;
  people: number;
  shares: Shares;
  /** The same shares for everyone else in the review. */
  rest: Shares;
};

export type FairnessGrouping = {
  name: string;
  kind: "team" | "level" | "location" | "field";
  /** Null with a reason when nothing can be shown for this grouping. */
  rows: FairnessRow[] | null;
  reason: "none-recorded" | "too-small" | null;
};

export type FairnessCheck = {
  reviewId: string;
  reviewName: string;
  /** False while the review is open: nothing else is filled in then. */
  closed: boolean;
  placed: number;
  /** Measures held back because too few people are in (or outside) them. */
  hidden: Measure[];
  overall: Shares | null;
  groupings: FairnessGrouping[];
};

type Member = {
  highPotential: boolean;
  highPerformance: boolean;
  successor: boolean;
};

const pct = (part: number, whole: number) =>
  whole ? Math.round((100 * part) / whole) : 0;

const KEY: Record<Measure, keyof Member> = {
  highPotential: "highPotential",
  highPerformance: "highPerformance",
  successors: "successor",
};

/** The measures that may be broken down for these people. */
export function shownMeasures(members: Member[]): Set<Measure> {
  return new Set(
    MEASURES.filter((m) =>
      measureShown(members.filter((x) => x[KEY[m]]).length, members.length),
    ),
  );
}

export function sharesOf(members: Member[], shown: Set<Measure>): Shares {
  const n = members.length;
  const share = (m: Measure) =>
    shown.has(m) ? pct(members.filter((x) => x[KEY[m]]).length, n) : null;
  return {
    highPotential: share("highPotential"),
    highPerformance: share("highPerformance"),
    successors: share("successors"),
  };
}

/**
 * Rows for one grouping. `groupOf` gives each member's group label. Groups
 * too small to show are combined into Other; a grouping with fewer than two
 * rows shows nothing.
 */
export function groupingRows<T extends Member>(
  members: T[],
  groupOf: (m: T) => string,
  shownSet = shownMeasures(members),
): FairnessRow[] | null {
  const byGroup = new Map<string, T[]>();
  for (const m of members) {
    const g = groupOf(m);
    byGroup.set(g, [...(byGroup.get(g) ?? []), m]);
  }
  const plan = comparisonGroups(
    new Map([...byGroup].map(([g, list]) => [g, list.length])),
  );
  if (!plan) return null;
  const shown = new Set(plan.shown);
  const sides = plan.shown.map((g) => ({
    group: g,
    other: false,
    members: byGroup.get(g) ?? [],
    rest: members.filter((m) => groupOf(m) !== g),
  }));
  if (plan.other > 0) {
    sides.push({
      group: OTHER,
      other: true,
      members: members.filter((m) => !shown.has(groupOf(m))),
      rest: members.filter((m) => shown.has(groupOf(m))),
    });
  }
  // A share of 0% or 100% on either side says something about every person
  // in it (people in the meeting know who is high potential), and one row's
  // "everyone else" is the other rows, so such a measure is held back for
  // the whole grouping.
  const allOrNone = (list: Member[], m: Measure) => {
    const n = list.filter((x) => x[KEY[m]]).length;
    return n === 0 || n === list.length;
  };
  const measures = new Set(
    [...shownSet].filter((m) => !sides.some((side) => allOrNone(side.members, m) || allOrNone(side.rest, m))),
  );
  return sides.map((side) => ({
    group: side.group,
    other: side.other,
    people: side.members.length,
    shares: sharesOf(side.members, measures),
    rest: sharesOf(side.rest, measures),
  }));
}

function grouping<T extends Member>(
  name: string,
  kind: FairnessGrouping["kind"],
  members: T[],
  groupOf: (m: T) => string,
  recorded: boolean,
  shown: Set<Measure>,
): FairnessGrouping {
  if (!recorded) return { name, kind, rows: null, reason: "none-recorded" };
  const rows = shown.size ? groupingRows(members, groupOf, shown) : null;
  return { name, kind, rows, reason: rows ? null : "too-small" };
}

/** The check for one review of this organization, or null if there's no such review. */
export async function getFairnessCheck(
  db: Db,
  orgId: string,
  reviewId: string,
): Promise<FairnessCheck | null> {
  const [review] = await db
    .select({
      id: talentReview.id,
      name: talentReview.name,
      status: talentReview.status,
      closedAt: talentReview.closedAt,
      frozen: talentReview.frozenFairness,
    })
    .from(talentReview)
    .where(and(eq(talentReview.orgId, orgId), eq(talentReview.id, reviewId)));
  if (!review) return null;
  if (review.status !== "closed")
    return {
      reviewId: review.id,
      reviewName: review.name,
      closed: false,
      placed: 0,
      hidden: [],
      overall: null,
      groupings: [],
    };

  // Worked out once after closing and kept, so two readings can't be compared.
  const closedAt = review.closedAt?.toISOString() ?? "";
  if (review.frozen?.version === FROZEN_VERSION && review.frozen.closedAt === closedAt) {
    return { ...(review.frozen.check as unknown as FairnessCheck), reviewId: review.id, reviewName: review.name };
  }
  const check = await workOutCheck(db, orgId, review);
  const stored = await db
    .update(talentReview)
    .set({ frozenFairness: { version: FROZEN_VERSION, closedAt, check: check as unknown as Record<string, unknown> } })
    .where(
      and(
        eq(talentReview.id, review.id),
        review.frozen ? sql`${talentReview.frozenFairness} = ${JSON.stringify(review.frozen)}::jsonb` : isNull(talentReview.frozenFairness),
      ),
    )
    .returning({ id: talentReview.id });
  // Someone else stored it first: use theirs.
  return stored.length ? check : getFairnessCheck(db, orgId, reviewId);
}

const FROZEN_VERSION = 1;

async function workOutCheck(db: Db, orgId: string, review: { id: string; name: string }): Promise<FairnessCheck> {
  const rows = await db
    .select({
      personId: talentPlacement.personId,
      performance: talentPlacement.performance,
      potential: talentPlacement.potential,
      team: team.name,
      level: person.level,
      location: person.location,
    })
    .from(talentPlacement)
    .innerJoin(
      person,
      and(eq(person.id, talentPlacement.personId), eq(person.orgId, orgId)),
    )
    .leftJoin(
      team,
      and(eq(team.id, talentPlacement.teamId), eq(team.orgId, orgId)),
    )
    .where(eq(talentPlacement.reviewId, review.id));
  const placed = rows.filter((r) => r.performance && r.potential);
  const ids = placed.map((r) => r.personId);

  const successorIds = ids.length
    ? new Set(
        (
          await db
            .selectDistinct({ personId: successor.personId })
            .from(successor)
            .innerJoin(
              keyRole,
              and(eq(keyRole.id, successor.roleId), eq(keyRole.orgId, orgId)),
            )
            .where(inArray(successor.personId, ids))
        ).map((r) => r.personId),
      )
    : new Set<string>();
  const [fields, values] = await Promise.all([
    listFairnessFields(db, orgId),
    fairnessValuesFor(db, orgId, ids),
  ]);

  const members = placed.map((r) => ({
    highPotential: r.potential === "high",
    highPerformance: r.performance === "high",
    successor: successorIds.has(r.personId),
    team: r.team ?? NO_TEAM,
    level: r.level?.trim() || NOT_RECORDED,
    location: r.location?.trim() || NOT_RECORDED,
    fairness: values.get(r.personId) ?? {},
  }));
  type M = (typeof members)[number];
  const has = (pick: (m: M) => boolean) => members.some(pick);
  const shown = shownMeasures(members);

  const groupings: FairnessGrouping[] = [
    grouping("Team", "team", members, (m) => m.team, members.length > 0, shown),
    grouping(
      "Level",
      "level",
      members,
      (m) => m.level,
      has((m) => m.level !== NOT_RECORDED),
      shown,
    ),
    grouping(
      "Location",
      "location",
      members,
      (m) => m.location,
      has((m) => m.location !== NOT_RECORDED),
      shown,
    ),
    ...fields.map((f) =>
      grouping(
        f.name,
        "field",
        members,
        (m) => m.fairness[f.id] ?? NOT_RECORDED,
        has((m) => Boolean(m.fairness[f.id])),
        shown,
      ),
    ),
  ];
  // The overall shares only once some comparison can be shown: they are about everyone placed.
  const anyShown = groupings.some((g) => g.rows);
  return {
    reviewId: review.id,
    reviewName: review.name,
    closed: true,
    placed: placed.length,
    hidden: MEASURES.filter((m) => !shown.has(m)),
    overall: anyShown ? sharesOf(members, shown) : null,
    groupings,
  };
}

const LOG_EVERY_MS = 60 * 60 * 1000;

/**
 * Note that someone opened the check, by review name only. Once an hour per
 * person and review, so reloading doesn't fill the activity record.
 */
export async function logFairnessView(
  db: Db,
  actor: Actor,
  reviewName: string,
  now = new Date(),
  action: "fairness_check_viewed" | "fairness_360_viewed" = "fairness_check_viewed",
) {
  const since = new Date(now.getTime() - LOG_EVERY_MS);
  const [recent] = await db
    .select({ id: activity.id })
    .from(activity)
    .where(
      and(
        eq(activity.organizationId, actor.orgId),
        eq(activity.userId, actor.userId),
        eq(activity.action, action),
        eq(activity.subject, reviewName),
        gt(activity.createdAt, since),
      ),
    )
    .orderBy(desc(activity.createdAt))
    .limit(1);
  if (!recent)
    await recordActivity(db, actor, action, {
      text: reviewName,
    });
}
