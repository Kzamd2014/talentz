/**
 * The fairness check for 360s (Release 5 task 10). For finished 360s in a
 * cohort or across the organization: the average 360 score (all raters) by
 * group of the people rated, and the gap between how people rated themselves
 * and how their raters did, each against everyone else. A "Worth a look" flag
 * shows only where the gap is 0.5 or more on the 1 to 5 scale and both sides
 * have 8 or more people. Wording approved by Kelly on Dec 22, 2026.
 *
 * Practitioners and owners only. The rules:
 * - Each person counts with their latest closed 360 that has a report
 *   (latestReports, through get360Results), using all raters' figures and
 *   the person's own ratings only: no rater groups, comments or names.
 * - Groups come from comparisonGroups (each row 5+, smaller groups combined
 *   into Other which is none or 5+, at least two rows). Groupings are never
 *   crossed.
 * - Every set of 360s behind a shown row, and the whole set, goes through the
 *   cohort view log (mayShow): shown only if every cell of 360s across all
 *   sets ever shown, cohort roll-ups included, still holds 5 or more. So
 *   comparing groupings, cohorts, or the check before and after one more 360
 *   can't single anyone out; such a grouping is held back instead.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { cohort, cohortMember, person, team } from "@/db/schema";
import { comparisonGroups } from "@/lib/privacy/floor";
import { mean, round2 } from "@/lib/scoring/score";
import { latestReports, mayShow } from "./cohorts";
import { fairnessValuesFor, listFairnessFields } from "./fairness-fields";
import { NO_TEAM, NOT_RECORDED, OTHER } from "./fairness-check";

/** A flag needs a gap at least this big on the 1 to 5 scale. */
export const FLAG_GAP = 0.5;
/** ...and at least this many people on each side. */
export const FLAG_PEOPLE = 8;

export type Measure360 = "score" | "selfGap";

export type Row360 = {
  group: string;
  other: boolean;
  people: number;
  /** Average for the group and for everyone else (2 decimals). */
  value: number;
  rest: number;
  /** Group minus everyone else (2 decimals). */
  gap: number;
  flag: boolean;
};

export type Grouping360 = {
  name: string;
  kind: "team" | "level" | "location" | "field";
  /** Per measure: rows, or null with a reason. */
  score: Row360[] | null;
  selfGap: Row360[] | null;
  reason: { score: Reason | null; selfGap: Reason | null };
};
export type Reason = "none-recorded" | "too-small" | "held-back";

export type Fairness360 = {
  scope: { cohortId: string; name: string } | null;
  people: number;
  /** People who also rated themselves. */
  selfRated: number;
  groupings: Grouping360[];
};

type Person360 = { key: string; score: number | null; selfGap: number | null; groups: Record<string, string> };

/** Whether a row's gap is worth a look: big enough, and both sides big enough not to be easy chance. */
export function isFlagged(gap: number, people: number, rest: number): boolean {
  return Math.abs(gap) >= FLAG_GAP && people >= FLAG_PEOPLE && rest >= FLAG_PEOPLE;
}

/** Rows for one measure of one grouping, before the view log is checked. */
export function rows360(people: { key: string; value: number; group: string }[]): { rows: Row360[]; sets: string[][] } | null {
  const by = new Map<string, typeof people>();
  for (const p of people) by.set(p.group, [...(by.get(p.group) ?? []), p]);
  const plan = comparisonGroups(new Map([...by].map(([g, list]) => [g, list.length])));
  if (!plan) return null;
  const shown = new Set(plan.shown);
  const avg = (list: typeof people) => round2(mean(list.map((p) => p.value)) ?? 0);
  const row = (group: string, other: boolean, inside: typeof people, outside: typeof people): Row360 => {
    const value = avg(inside);
    const rest = avg(outside);
    const gap = round2(value - rest);
    return { group, other, people: inside.length, value, rest, gap, flag: !other && isFlagged(gap, inside.length, outside.length) };
  };
  const rows = plan.shown.map((g) => row(g, false, by.get(g) ?? [], people.filter((p) => p.group !== g)));
  const sets = plan.shown.map((g) => (by.get(g) ?? []).map((p) => p.key));
  if (plan.other > 0) {
    const inOther = people.filter((p) => !shown.has(p.group));
    rows.push(row(OTHER, true, inOther, people.filter((p) => shown.has(p.group))));
    sets.push(inOther.map((p) => p.key));
  }
  sets.push(people.map((p) => p.key));
  return { rows, sets };
}

async function measureRows(
  db: Db,
  orgId: string,
  people: Person360[],
  measure: Measure360,
  groupOf: (p: Person360) => string,
): Promise<{ rows: Row360[] | null; reason: Reason | null }> {
  const values = people.flatMap((p) => {
    const value = p[measure];
    return value === null ? [] : [{ key: p.key, value, group: groupOf(p) }];
  });
  const built = rows360(values);
  if (!built) return { rows: null, reason: "too-small" };
  if (!(await mayShow(db, orgId, built.sets))) return { rows: null, reason: "held-back" };
  return { rows: built.rows, reason: null };
}

/** The check for a cohort of this organization, or for everyone (cohortId null). Null if the cohort isn't found. */
export async function getFairness360(db: Db, orgId: string, cohortId: string | null): Promise<Fairness360 | null> {
  let scope: Fairness360["scope"] = null;
  let ids: string[] | null = null;
  if (cohortId) {
    const [c] = await db.select({ id: cohort.id, name: cohort.name }).from(cohort).where(and(eq(cohort.orgId, orgId), eq(cohort.id, cohortId)));
    if (!c) return null;
    scope = { cohortId: c.id, name: c.name };
    ids = (await db.select({ id: cohortMember.personId }).from(cohortMember).where(eq(cohortMember.cohortId, c.id))).map((r) => r.id);
  }
  const rows = ids && !ids.length
    ? []
    : await db
        .select({ id: person.id, teamId: person.teamId, team: team.name, level: person.level, location: person.location })
        .from(person)
        .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
        .where(and(eq(person.orgId, orgId), ids ? inArray(person.id, ids) : undefined));
  const reports = await latestReports(db, orgId, rows);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const [fields, values] = await Promise.all([listFairnessFields(db, orgId), fairnessValuesFor(db, orgId, reports.map((r) => r.personId))]);

  const people: Person360[] = reports.map((r) => {
    const p = byId.get(r.personId);
    const score = r.scores.overall.mean;
    const self = r.self?.overall.mean ?? null;
    const fair = values.get(r.personId) ?? {};
    return {
      key: r.key,
      score,
      selfGap: score !== null && self !== null ? round2(self - score) : null,
      groups: {
        team: p?.team ?? NO_TEAM,
        level: p?.level?.trim() || NOT_RECORDED,
        location: p?.location?.trim() || NOT_RECORDED,
        ...Object.fromEntries(fields.map((f) => [`field:${f.id}`, fair[f.id] ?? NOT_RECORDED])),
      },
    };
  });

  const groupings: Grouping360[] = [];
  const specs: { name: string; kind: Grouping360["kind"]; key: string }[] = [
    { name: "Team", kind: "team", key: "team" },
    { name: "Level", kind: "level", key: "level" },
    { name: "Location", kind: "location", key: "location" },
    ...fields.map((f) => ({ name: f.name, kind: "field" as const, key: `field:${f.id}` })),
  ];
  for (const spec of specs) {
    const groupOf = (p: Person360) => p.groups[spec.key];
    const recorded = spec.kind === "team" ? people.length > 0 : people.some((p) => groupOf(p) !== NOT_RECORDED);
    if (!recorded) {
      groupings.push({ name: spec.name, kind: spec.kind, score: null, selfGap: null, reason: { score: "none-recorded", selfGap: "none-recorded" } });
      continue;
    }
    const score = await measureRows(db, orgId, people, "score", groupOf);
    const selfGap = await measureRows(db, orgId, people, "selfGap", groupOf);
    groupings.push({ name: spec.name, kind: spec.kind, score: score.rows, selfGap: selfGap.rows, reason: { score: score.reason, selfGap: selfGap.reason } });
  }
  return {
    scope,
    people: people.filter((p) => p.score !== null).length,
    selfRated: people.filter((p) => p.selfGap !== null).length,
    groupings,
  };
}
