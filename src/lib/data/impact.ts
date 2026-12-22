/**
 * Impact over time (Release 5 task 5, docs/release-5-plan.md): figures from
 * across the organization, as series of points, for the impact dashboard.
 *
 * Privacy rules:
 * - Survey and readiness figures come only from frozen snapshots
 *   (assessment.frozen_results with results_frozen_at set, current
 *   RESULTS_VERSION, state "ready"). Nothing here scores responses itself,
 *   so the 5-response floor and the subtraction rules already applied to
 *   every figure when the snapshot was taken.
 * - A group filter reads the group's figures from the same snapshot, and
 *   only where that snapshot showed the group. No new combination of
 *   responses is ever worked out, so no view can reveal more than the
 *   results page of each round already did. A round where the group wasn't
 *   shown is counted in `hidden`, without saying why or how many answered.
 * - 360 cohorts use getCohortRollup with onlyShown: only figures the cohort
 *   page already showed (and logged), and nothing new is logged.
 * - Practitioners only. `group` is one group a snapshot showed. Before any
 *   audience other than practitioners (managers, share links) or any filter
 *   that combines groups or teams, add the subtraction check and a view log
 *   (planned for tasks 6 and 7); don't reuse this as it is. Share links
 *   use it through impact-share.ts, which keeps only what a practitioner may
 *   pass on; managers get team-impact.ts, built from their team results.
 * - Talent review and succession figures are counts the practitioner sees
 *   by name elsewhere; bench strength history is counts only.
 * Every function takes the practitioner's organization id.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import type { Db } from "@/db";
import { adoptionMeasure, adoptionValue, assessment, benchSnapshot, change, talentPlacement, talentReview } from "@/db/schema";
import { round2, type Scores } from "@/lib/scoring/score";
import { getCohortRollup, listCohorts } from "./cohorts";
import { type Results, RESULTS_VERSION } from "./results";
import { listRoles, successionSummary } from "./succession";

export type ImpactKind = "survey" | "readiness" | "adoption" | "cohort" | "review" | "bench";
export type ImpactUnit = "score" | "value" | "share" | "roles";

export type ImpactPoint = {
  /** Where the figure comes from (an assessment, review, measure value or snapshot). */
  sourceId: string;
  /** A short label for the round: its round label, or the survey or review name. */
  label: string;
  /** When the figure was fixed: frozen, recorded, closed or taken (ISO). */
  at: string;
  value: number;
};

export type ImpactSeries = {
  key: string;
  kind: ImpactKind;
  title: string;
  unit: ImpactUnit;
  /** The page the figures come from. */
  href: string;
  changeId: string | null;
  /** Adoption target, or the number of key roles for bench strength. */
  target: number | null;
  /** Measure unit for adoption values, such as "%". */
  valueUnit?: string | null;
  points: ImpactPoint[];
  /** Survey competencies (themes) by round, where the survey has them. */
  parts?: { name: string; points: ImpactPoint[] }[];
  /** Bench strength: key roles with no successor named, at the latest snapshot. */
  noSuccessor?: number;
};

export type ImpactFilter = { from?: Date | null; to?: Date | null; changeId?: string | null; group?: string | null };

export type Impact = {
  series: ImpactSeries[];
  /** Rounds left out because the chosen group wasn't shown in them. */
  hidden: number;
  /** Groups that can be chosen: those shown in at least one frozen round. */
  groups: string[];
  changes: { id: string; name: string }[];
};

type Frozen = {
  id: string;
  name: string;
  changeId: string | null;
  roundLabel: string | null;
  parentId: string | null;
  frozenAt: Date;
  scores: Scores;
  groups: { name: string; scores: Scores }[];
};

const inPeriod = (at: Date, f: ImpactFilter) => (!f.from || at >= f.from) && (!f.to || at <= f.to);

/** Frozen, floor-passing survey snapshots of the organization, oldest first. */
async function frozenSurveys(db: Db, orgId: string): Promise<Frozen[]> {
  const rows = await db
    .select({
      id: assessment.id,
      name: assessment.name,
      changeId: assessment.changeId,
      roundLabel: assessment.roundLabel,
      parentId: assessment.parentAssessmentId,
      frozenAt: assessment.resultsFrozenAt,
      frozen: assessment.frozenResults,
    })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey"), isNotNull(assessment.resultsFrozenAt)))
    .orderBy(asc(assessment.resultsFrozenAt), asc(assessment.createdAt));
  const out: Frozen[] = [];
  for (const r of rows) {
    const results = r.frozen?.version === RESULTS_VERSION ? (r.frozen.results as Results) : null;
    if (!r.frozenAt || !results || results.state !== "ready") continue;
    out.push({
      id: r.id,
      name: r.name,
      changeId: r.changeId,
      roundLabel: r.roundLabel,
      parentId: r.parentId,
      frozenAt: r.frozenAt,
      scores: results.scores,
      groups: results.groups.flatMap((g) => (g.shown ? [{ name: g.name, scores: g.scores }] : [])),
    });
  }
  return out;
}

/** The figures to use for a round: everyone's, or the chosen group's if that round showed it. */
function figuresFor(s: Frozen, group: string | null | undefined): Scores | null {
  if (!group) return s.scores;
  return s.groups.find((g) => g.name === group)?.scores ?? null;
}

function scorePoints(rounds: Frozen[], f: ImpactFilter, counter: { hidden: number }) {
  const points: ImpactPoint[] = [];
  const parts = new Map<string, ImpactPoint[]>();
  for (const s of rounds) {
    if (!inPeriod(s.frozenAt, f)) continue;
    const scores = figuresFor(s, f.group);
    if (!scores) {
      counter.hidden += 1;
      continue;
    }
    const base = { sourceId: s.id, label: s.roundLabel ?? s.name, at: s.frozenAt.toISOString() };
    if (scores.overall.mean !== null) points.push({ ...base, value: round2(scores.overall.mean) });
    for (const c of scores.competencies) {
      if (c.mean === null) continue;
      const list = parts.get(c.name) ?? [];
      list.push({ ...base, value: round2(c.mean) });
      parts.set(c.name, list);
    }
  }
  return { points, parts: [...parts].map(([name, pts]) => ({ name, points: pts })) };
}

/** Rerun chains: each survey joins the chain of the round it reran. */
function chains(surveys: Frozen[], allParents: Map<string, string | null>): Map<string, Frozen[]> {
  const rootOf = (id: string) => {
    let current = id;
    const seen = new Set<string>();
    for (;;) {
      const parent = allParents.get(current);
      if (!parent || seen.has(parent)) return current;
      seen.add(current);
      current = parent;
    }
  };
  const out = new Map<string, Frozen[]>();
  for (const s of surveys) {
    const root = rootOf(s.id);
    out.set(root, [...(out.get(root) ?? []), s]);
  }
  return out;
}

/** Everything the impact dashboard shows, for the chosen period, change and group. */
export async function getImpact(db: Db, orgId: string, filter: ImpactFilter = {}): Promise<Impact> {
  const f = filter;
  const counter = { hidden: 0 };
  const series: ImpactSeries[] = [];

  const changes = await db
    .select({ id: change.id, name: change.name })
    .from(change)
    .where(eq(change.orgId, orgId))
    .orderBy(asc(change.name));
  const changeId = f.changeId && changes.some((c) => c.id === f.changeId) ? f.changeId : null;
  if (f.changeId && !changeId) return { series: [], hidden: 0, groups: [], changes };

  const surveys = await frozenSurveys(db, orgId);
  const groups = [...new Set(surveys.flatMap((s) => s.groups.map((g) => g.name)))].sort((a, b) => a.localeCompare(b));

  // Surveys, one series per rerun chain.
  const parents = new Map(
    (
      await db
        .select({ id: assessment.id, parent: assessment.parentAssessmentId })
        .from(assessment)
        .where(eq(assessment.orgId, orgId))
    ).map((r) => [r.id, r.parent]),
  );
  for (const [root, rounds] of chains(surveys, parents)) {
    const inChange = changeId ? rounds.filter((r) => r.changeId === changeId) : rounds;
    if (inChange.length === 0) continue;
    const { points, parts } = scorePoints(inChange, f, counter);
    if (points.length === 0) continue;
    const latest = inChange[inChange.length - 1];
    series.push({
      key: `survey:${root}`,
      kind: "survey",
      title: latest.name,
      unit: "score",
      href: `/dashboard/assessments/${latest.id}/results`,
      changeId: latest.changeId,
      target: null,
      points,
      parts,
    });
  }

  // Readiness: each change's rounds in order.
  for (const c of changes) {
    if (changeId && c.id !== changeId) continue;
    const rounds = surveys.filter((s) => s.changeId === c.id);
    if (rounds.length === 0) continue;
    const { points } = scorePoints(rounds, f, { hidden: 0 });
    if (points.length === 0) continue;
    series.push({ key: `readiness:${c.id}`, kind: "readiness", title: c.name, unit: "score", href: `/dashboard/changes/${c.id}`, changeId: c.id, target: null, points });
  }

  // Everything below has no survey groups, so a group filter leaves it out.
  if (!f.group) {
    // Adoption measures: values the practitioner recorded, against target.
    const measures = await db
      .select({ id: adoptionMeasure.id, name: adoptionMeasure.name, unit: adoptionMeasure.unit, target: adoptionMeasure.target, changeId: adoptionMeasure.changeId })
      .from(adoptionMeasure)
      .where(and(eq(adoptionMeasure.orgId, orgId), changeId ? eq(adoptionMeasure.changeId, changeId) : undefined))
      .orderBy(asc(adoptionMeasure.createdAt));
    const values = measures.length
      ? await db
          .select()
          .from(adoptionValue)
          .where(inArray(adoptionValue.measureId, measures.map((m) => m.id)))
          .orderBy(asc(adoptionValue.recordedOn))
      : [];
    for (const m of measures) {
      const points = values
        .filter((v) => v.measureId === m.id)
        .map((v) => ({ sourceId: v.id, label: v.recordedOn, at: new Date(`${v.recordedOn}T00:00:00Z`).toISOString(), value: v.value }))
        .filter((p) => inPeriod(new Date(p.at), f));
      if (points.length === 0) continue;
      series.push({ key: `adoption:${m.id}`, kind: "adoption", title: m.name, unit: "value", valueUnit: m.unit, href: `/dashboard/changes/${m.changeId}/adoption`, changeId: m.changeId, target: m.target, points });
    }

    if (!changeId) {
      // 360 cohorts: the roll-up and its change since the previous round, as the cohort page shows them.
      for (const c of await listCohorts(db, orgId)) {
        const r = await getCohortRollup(db, orgId, c.id, { onlyShown: true });
        if (r.state !== "ready" || r.overall.mean === null) continue;
        const now = { sourceId: c.id, label: "Latest round", at: new Date().toISOString(), value: round2(r.overall.mean) };
        const points: ImpactPoint[] = [];
        if (r.change.state === "ready" && r.change.overall !== null) {
          points.push({ sourceId: c.id, label: "Previous round", at: now.at, value: round2(r.overall.mean - r.change.overall) });
        }
        points.push(now);
        series.push({ key: `cohort:${c.id}`, kind: "cohort", title: r.name, unit: "score", href: `/dashboard/feedback/cohorts/${c.id}`, changeId: null, target: null, points });
      }

      // Talent reviews: share of people placed in the top row (high potential), per closed review.
      const reviews = await db
        .select({ id: talentReview.id, name: talentReview.name, closedAt: talentReview.closedAt })
        .from(talentReview)
        .where(and(eq(talentReview.orgId, orgId), eq(talentReview.status, "closed"), isNotNull(talentReview.closedAt)))
        .orderBy(asc(talentReview.closedAt));
      const placed = reviews.length
        ? await db
            .select({ reviewId: talentPlacement.reviewId, potential: talentPlacement.potential, performance: talentPlacement.performance })
            .from(talentPlacement)
            .where(inArray(talentPlacement.reviewId, reviews.map((r) => r.id)))
        : [];
      const reviewPoints: ImpactPoint[] = [];
      for (const r of reviews) {
        if (!r.closedAt || !inPeriod(r.closedAt, f)) continue;
        const inBox = placed.filter((p) => p.reviewId === r.id && p.potential && p.performance);
        if (inBox.length === 0) continue;
        const top = inBox.filter((p) => p.potential === "high").length;
        reviewPoints.push({ sourceId: r.id, label: r.name, at: r.closedAt.toISOString(), value: round2(top / inBox.length) });
      }
      if (reviewPoints.length) {
        const last = reviewPoints[reviewPoints.length - 1];
        series.push({ key: "review:top-row", kind: "review", title: "Top row of the 9-box", unit: "share", href: `/dashboard/reviews/${last.sourceId}/grid`, changeId: null, target: null, points: reviewPoints });
      }

      // Bench strength: roles with a successor ready now, from the saved snapshots.
      const snaps = await db
        .select()
        .from(benchSnapshot)
        .where(
          and(
            eq(benchSnapshot.orgId, orgId),
            f.from ? gte(benchSnapshot.takenAt, f.from) : undefined,
            f.to ? lte(benchSnapshot.takenAt, f.to) : undefined,
          ),
        )
        .orderBy(asc(benchSnapshot.takenAt));
      const benchPoints = snaps
        .filter((s) => s.roles > 0)
        .map((s) => ({ sourceId: s.id, label: s.takenAt.toISOString().slice(0, 10), at: s.takenAt.toISOString(), value: s.readyNow }));
      if (benchPoints.length) {
        const last = snaps[snaps.length - 1];
        series.push({ key: "bench", kind: "bench", title: "Key roles with a successor ready now", unit: "roles", href: "/dashboard/succession", changeId: null, target: last.roles, noSuccessor: last.noSuccessor, points: benchPoints });
      }
    }
  }

  return { series, hidden: counter.hidden, groups, changes };
}

// --- Bench strength snapshots ------------------------------------------------

const MONTH = 30 * 86_400_000;

/** Save today's bench strength: counts only. */
export async function saveBenchSnapshot(db: Db, orgId: string, now = new Date()) {
  const summary = successionSummary(await listRoles(db, orgId));
  if (summary.roles === 0) return false;
  await db.insert(benchSnapshot).values({
    orgId,
    takenAt: now,
    roles: summary.roles,
    readyNow: summary.roles - summary.noReadyNow.length,
    noSuccessor: summary.noSuccessor,
  });
  return true;
}

/** The daily job: a snapshot when the last is a month old or there is none. */
export async function saveMonthlyBenchSnapshot(db: Db, orgId: string, now = new Date()) {
  const [last] = await db
    .select({ takenAt: benchSnapshot.takenAt })
    .from(benchSnapshot)
    .where(eq(benchSnapshot.orgId, orgId))
    .orderBy(desc(benchSnapshot.takenAt))
    .limit(1);
  if (last && now.getTime() - last.takenAt.getTime() < MONTH) return false;
  return saveBenchSnapshot(db, orgId, now);
}
