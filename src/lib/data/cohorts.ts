/**
 * Cohort 360 roll-ups (Release 4): combined 360 results for a named group of
 * people, such as everyone in a leadership program. Only cohort-level
 * figures are ever returned, never any one person's.
 *
 * The rules, all enforced here:
 * - Each person counts with their latest 360 that has a report (closed, 5+
 *   raters), read through get360Results, so every figure behind it already
 *   passed the 360 rules. Only All raters' figures are used: no rater groups,
 *   no comments and never the person's own ratings.
 * - A roll-up needs COHORT_FLOOR (5) or more people with such a 360. Each
 *   person's 360 has 5+ raters, so every figure has 25+ responses behind it.
 * - Every competency shown has a figure for every person counted, so all
 *   figures rest on the same people.
 * - Spread is one number (the standard deviation across people), never a
 *   lowest, highest or band count that could point at one person.
 * - Subtraction across roll-ups: every set of 360s whose figures have been
 *   shown is logged (cohort_view), even after the cohort changes or is
 *   deleted. A new set shows only if, with it, every "cell" of 360s (those
 *   in exactly the same logged sets) still holds 5 or more (cellsSafe). Any
 *   sum that adding and subtracting shown roll-ups can reach is then a total
 *   over whole cells, so nothing smaller than 5 people's 360s can be worked
 *   out, however many cohorts are compared. Each 360 is logged with when its
 *   figures were frozen, so one whose figures moved after a reopen counts as
 *   new. Checked under an advisory lock.
 * - Change between rounds uses people whose latest report is a rerun of an
 *   earlier 360 with a report, and needs 5 such people. Change reveals the
 *   totals of both rounds, so both sets go through the same log as scores.
 * - Managers see a roll-up only if 5 or more of the people counted are on
 *   their own teams, never the member list, rater numbers, rerun counts or
 *   who has no finished 360. People whose 360 report is shared with the
 *   manager, and the manager's own 360, are left out of the manager's
 *   figures (the manager could subtract a known report), and the set that is left goes through the same log, so a
 *   report shared later pauses the manager's roll-up instead of exposing
 *   anyone. Known limit: a report shared after the manager saw a roll-up
 *   lets them subtract it from that earlier roll-up, leaving the others'
 *   combined figures (still 4 or more people). A manager's view logs its
 *   smaller set too, which can pause the practitioners' view of the same
 *   cohort until 5 more people's 360s are added: privacy wins.
 */
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, cohort, cohortMember, cohortView, managerTeam, organization, person, team, user } from "@/db/schema";
import { compareScores, mean, round2, type Scores } from "@/lib/scoring/score";
import { get360Results } from "./feedback-results";
import { peopleSharedWith } from "./feedback-report";
import { personLabel } from "./pseudonyms";

export const COHORT_FLOOR = 5;
export const COHORT_NAME_MAX = 120;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type CohortFigure = { name: string; mean: number | null; target: number | null; gap: number | null; spread: number | null };
export type CohortChange =
  | { state: "none" }
  | { state: "too-few"; people: number; needed: number }
  | { state: "withheld"; people: number }
  /** For managers: change that can't show, with no count. */
  | { state: "unavailable" }
  | { state: "ready"; people: number; overall: number | null; rows: { name: string; change: number | null }[] };

export type CohortRollup =
  | { state: "not-found" }
  | { state: "too-few"; name: string; members: number; people: number; needed: number }
  | { state: "withheld"; name: string; members: number; people: number }
  /** For managers, any roll-up that can't show: no counts at all. */
  | { state: "unavailable"; name: string }
  | {
      state: "ready";
      name: string;
      members: number;
      /** People counted: members with a finished 360 report. */
      people: number;
      /** Rater responses behind the figures, in total. Null for managers. */
      responses: number | null;
      overall: CohortFigure;
      competencies: CohortFigure[];
      change: CohortChange;
    };

// --- Managing cohorts (practitioners) --------------------------------------

export async function listCohorts(db: Db, orgId: string) {
  return db
    .select({ id: cohort.id, name: cohort.name, members: count(cohortMember.personId), createdAt: cohort.createdAt })
    .from(cohort)
    .leftJoin(cohortMember, eq(cohortMember.cohortId, cohort.id))
    .where(eq(cohort.orgId, orgId))
    .groupBy(cohort.id)
    .orderBy(asc(cohort.name));
}

export async function getCohort(db: Db, orgId: string, cohortId: string) {
  const [row] = await db.select({ id: cohort.id, name: cohort.name }).from(cohort).where(and(eq(cohort.orgId, orgId), eq(cohort.id, cohortId)));
  if (!row) return null;
  const members = await db
    .select({ id: person.id, label: personLabel })
    .from(cohortMember)
    .innerJoin(person, and(eq(person.id, cohortMember.personId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, person.orgId))
    .where(eq(cohortMember.cohortId, cohortId))
    .orderBy(asc(personLabel));
  return { ...row, members };
}

export type CohortSave = { ok: true; id: string } | { ok: false; reason: "not-found" | "name" | "people" };

/** People ids that are on this organization's list, deduplicated. */
async function ownPeople(db: Db | Tx, orgId: string, personIds: string[]) {
  const ids = [...new Set(personIds)];
  if (!ids.length) return [];
  const rows = await db.select({ id: person.id }).from(person).where(and(eq(person.orgId, orgId), inArray(person.id, ids)));
  return rows.map((r) => r.id);
}

export async function createCohort(db: Db, orgId: string, input: { name: string; personIds: string[] }): Promise<CohortSave> {
  const name = input.name.trim();
  if (!name || name.length > COHORT_NAME_MAX) return { ok: false, reason: "name" };
  return db.transaction(async (tx) => {
    const ids = await ownPeople(tx, orgId, input.personIds);
    if (input.personIds.length && ids.length !== new Set(input.personIds).size) return { ok: false, reason: "people" } as const;
    const [created] = await tx.insert(cohort).values({ orgId, name }).returning({ id: cohort.id });
    if (ids.length) await tx.insert(cohortMember).values(ids.map((personId) => ({ cohortId: created.id, personId })));
    return { ok: true, id: created.id } as const;
  });
}

/** Rename a cohort and replace its members. */
export async function updateCohort(db: Db, orgId: string, cohortId: string, input: { name: string; personIds: string[] }): Promise<CohortSave> {
  const name = input.name.trim();
  if (!name || name.length > COHORT_NAME_MAX) return { ok: false, reason: "name" };
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ id: cohort.id }).from(cohort).where(and(eq(cohort.orgId, orgId), eq(cohort.id, cohortId))).for("update");
    if (!row) return { ok: false, reason: "not-found" } as const;
    const ids = await ownPeople(tx, orgId, input.personIds);
    if (ids.length !== new Set(input.personIds).size) return { ok: false, reason: "people" } as const;
    await tx.update(cohort).set({ name }).where(eq(cohort.id, cohortId));
    await tx.delete(cohortMember).where(eq(cohortMember.cohortId, cohortId));
    if (ids.length) await tx.insert(cohortMember).values(ids.map((personId) => ({ cohortId, personId })));
    return { ok: true, id: cohortId } as const;
  });
}

export async function deleteCohort(db: Db, orgId: string, cohortId: string) {
  const deleted = await db.delete(cohort).where(and(eq(cohort.orgId, orgId), eq(cohort.id, cohortId))).returning({ id: cohort.id });
  return deleted.length > 0;
}

// --- The roll-up --------------------------------------------------------------

export type Counted = {
  personId: string;
  teamId: string | null;
  /** The 360 and when its figures were frozen, for the view log. */
  key: string;
  scores: Scores;
  before: { key: string; scores: Scores } | null;
};
const keyOf = (id: string, frozenAt: string | undefined) => `${id}@${frozenAt ?? ""}`;

/** Each member's latest 360 with a report, and the round before it if that has one too. */
async function counted(db: Db, orgId: string, cohortId: string): Promise<{ members: number; people: Counted[] }> {
  const members = await db
    .select({ id: person.id, teamId: person.teamId })
    .from(cohortMember)
    .innerJoin(person, and(eq(person.id, cohortMember.personId), eq(person.orgId, orgId)))
    .where(eq(cohortMember.cohortId, cohortId));
  return { members: members.length, people: await latestReports(db, orgId, members) };
}

/**
 * Each person's latest closed 360 that has a report (read through
 * get360Results, so every figure already passed the 360 rules), with the
 * person's own ratings for the fairness check. Practitioners only.
 */
export async function latestReports(
  db: Db,
  orgId: string,
  members: { id: string; teamId: string | null }[],
): Promise<(Counted & { self: Scores | null })[]> {
  if (!members.length) return [];
  const all360s = await db
    .select({ id: assessment.id, personId: assessment.subjectPersonId, parentId: assessment.parentAssessmentId })
    .from(assessment)
    .where(
      and(
        eq(assessment.orgId, orgId),
        eq(assessment.kind, "feedback_360"),
        eq(assessment.status, "closed"),
        inArray(
          assessment.subjectPersonId,
          members.map((m) => m.id),
        ),
      ),
    )
    .orderBy(desc(assessment.round), desc(assessment.createdAt));
  const people: (Counted & { self: Scores | null })[] = [];
  for (const m of members) {
    for (const a of all360s.filter((x) => x.personId === m.id)) {
      const r = await get360Results(db, orgId, a.id);
      if (r.state !== "ready") continue;
      let before: Counted["before"] = null;
      if (a.parentId) {
        const p = await get360Results(db, orgId, a.parentId);
        if (p.state === "ready") before = { key: keyOf(a.parentId, p.frozenAt), scores: p.all };
      }
      people.push({ personId: m.id, teamId: m.teamId, key: keyOf(a.id, r.frozenAt), scores: r.all, before, self: r.self });
      break;
    }
  }
  return people;
}

function sd(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = values.reduce((a, b) => a + b, 0) / values.length;
  return round2(Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / values.length));
}

/** Competency names every person has a figure for, in the first person's order. */
function sharedNames(rows: Map<string, number | null>[], order: string[]): string[] {
  return order.filter((name) => rows.every((r) => typeof r.get(name) === "number"));
}

/** Roll-up figures for people who each have a report. Never returns a per-person value. */
export function rollUp(people: { scores: Scores }[]): { overall: CohortFigure; competencies: CohortFigure[]; responses: number } {
  const byPerson = people.map((p) => new Map(p.scores.competencies.filter((c) => c.items.length > 0).map((c) => [c.name, c.mean])));
  const first = people[0]?.scores.competencies.filter((c) => c.items.length > 0) ?? [];
  const names = sharedNames(byPerson, first.map((c) => c.name));
  const competencies = names.map((name) => {
    const values = byPerson.map((m) => m.get(name) as number);
    const targets = new Set(people.map((p) => p.scores.competencies.find((c) => c.name === name)?.target ?? null));
    const target = targets.size === 1 ? [...targets][0] : null;
    const avg = mean(values);
    return { name, mean: avg, target, gap: avg !== null && target !== null ? round2(target - avg) : null, spread: sd(values) };
  });
  const overalls = people.map((p) => p.scores.overall.mean).filter((v): v is number => v !== null);
  const overallMean = overalls.length === people.length ? mean(overalls) : null;
  return {
    overall: { name: "Overall", mean: overallMean, target: null, gap: null, spread: overallMean === null ? null : sd(overalls) },
    competencies,
    responses: people.reduce((n, p) => n + p.scores.responses, 0),
  };
}

/** Average change per competency across people with a rerun. */
export function rollUpChange(pairs: { before: Scores; scores: Scores }[]) {
  const diffs = pairs.map((p) => compareScores(p.before, p.scores));
  const byPerson = diffs.map((d) => new Map(d.rows.map((r) => [r.name, r.change])));
  const names = sharedNames(byPerson, diffs[0]?.rows.map((r) => r.name) ?? []);
  const overall = diffs.map((d) => d.overall.change).filter((v): v is number => v !== null);
  return {
    overall: overall.length === diffs.length ? mean(overall) : null,
    rows: names.map((name) => ({ name, change: mean(byPerson.map((m) => m.get(name) as number)) })),
  };
}

/**
 * Can these sets all be shown? Group every 360 by exactly which sets it is in;
 * each group (cell) must hold 0 or COHORT_FLOOR+ 360s. Sums of shown sets,
 * added or subtracted, can then only reach whole cells.
 */
export function cellsSafe(sets: string[][]): boolean {
  const cells = new Map<string, number>();
  const membership = new Map<string, number[]>();
  sets.forEach((set, n) => {
    for (const key of new Set(set)) membership.set(key, [...(membership.get(key) ?? []), n]);
  });
  for (const ins of membership.values()) {
    const cell = ins.join(",");
    cells.set(cell, (cells.get(cell) ?? 0) + 1);
  }
  return [...cells.values()].every((n) => n >= COHORT_FLOOR);
}

/**
 * May these sets of 360s be shown together? Yes if each was shown before, or
 * if every cell is still 5+ with them added to every set shown before (then
 * they are logged). Scores and change share one log: a change reveals both
 * its later and its earlier rounds' totals, so both go in as sets.
 */
export async function mayShow(db: Db, orgId: string, sets: string[][], record = true): Promise<boolean> {
  const sortedSets = sets.map((keys) => [...new Set(keys)].sort());
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`cohort_view:${orgId}`}))`);
    const shown = (await tx.select({ keys: cohortView.keys }).from(cohortView).where(eq(cohortView.orgId, orgId))).map((r) => r.keys);
    const seen = new Set(shown.map((s) => [...s].sort().join(" ")));
    const fresh = sortedSets.filter((s, n) => !seen.has(s.join(" ")) && sortedSets.findIndex((t) => t.join(" ") === s.join(" ")) === n);
    if (!fresh.length) return true;
    if (!record) return false;
    if (!cellsSafe([...shown, ...fresh])) return false;
    await tx.insert(cohortView).values(fresh.map((keys) => ({ orgId, keys })));
    return true;
  });
}

async function rollupOf(db: Db, orgId: string, c: { name: string; id: string }, data: { members: number; people: Counted[] }, record = true): Promise<CohortRollup> {
  const { members, people } = data;
  if (people.length < COHORT_FLOOR) return { state: "too-few", name: c.name, members, people: people.length, needed: COHORT_FLOOR };
  if (!(await mayShow(db, orgId, [people.map((p) => p.key)], record))) return { state: "withheld", name: c.name, members, people: people.length };

  const pairs = people.flatMap((p) => (p.before ? [{ scores: p.scores, before: p.before.scores, after: p.key, earlier: p.before.key }] : []));
  let change: CohortChange;
  if (!pairs.length) change = { state: "none" };
  else if (pairs.length < COHORT_FLOOR) change = { state: "too-few", people: pairs.length, needed: COHORT_FLOOR };
  else if (!(await mayShow(db, orgId, [pairs.map((p) => p.after), pairs.map((p) => p.earlier)], record))) change = { state: "withheld", people: pairs.length };
  else change = { state: "ready", people: pairs.length, ...rollUpChange(pairs) };

  return { state: "ready", name: c.name, members, people: people.length, ...rollUp(people), change };
}

/**
 * A cohort's roll-up for practitioners. With `onlyShown`, nothing new is
 * logged: only figures the cohort page has already shown come back (the
 * impact dashboard uses this, so opening it never changes what the cohort
 * page may show later).
 */
export async function getCohortRollup(db: Db, orgId: string, cohortId: string, opts: { onlyShown?: boolean } = {}): Promise<CohortRollup> {
  const [c] = await db.select({ id: cohort.id, name: cohort.name }).from(cohort).where(and(eq(cohort.orgId, orgId), eq(cohort.id, cohortId)));
  if (!c) return { state: "not-found" };
  return rollupOf(db, orgId, c, await counted(db, orgId, cohortId), !opts.onlyShown);
}

// --- Managers ---------------------------------------------------------------

async function managerTeamIds(db: Db, orgId: string, userId: string) {
  const rows = await db
    .select({ id: team.id })
    .from(managerTeam)
    .innerJoin(team, and(eq(team.id, managerTeam.teamId), eq(team.orgId, orgId)))
    .where(eq(managerTeam.userId, userId));
  return new Set(rows.map((r) => r.id));
}

const coversTeams = (people: Counted[], teams: Set<string>) => people.filter((p) => p.teamId !== null && teams.has(p.teamId)).length >= COHORT_FLOOR;

/** Cohorts this manager may see: 5 or more of the people counted are on their own teams. */
export async function listManagerCohorts(db: Db, orgId: string, userId: string) {
  const teams = await managerTeamIds(db, orgId, userId);
  if (!teams.size) return [];
  const candidates = await db
    .selectDistinct({ id: cohort.id, name: cohort.name })
    .from(cohort)
    .innerJoin(cohortMember, eq(cohortMember.cohortId, cohort.id))
    .innerJoin(person, and(eq(person.id, cohortMember.personId), eq(person.orgId, orgId)))
    .where(and(eq(cohort.orgId, orgId), inArray(person.teamId, [...teams])))
    .orderBy(asc(cohort.name));
  const shown: { id: string; name: string }[] = [];
  for (const c of candidates) {
    if (coversTeams((await counted(db, orgId, c.id)).people, teams)) shown.push(c);
  }
  return shown;
}

/**
 * A cohort's roll-up for a manager: not-found unless 5+ of the people counted
 * are on their teams. People whose report the manager can see are left out of
 * the figures, and nothing but the figures and the number of people shows.
 */
export async function getManagerCohortRollup(db: Db, orgId: string, userId: string, cohortId: string): Promise<CohortRollup> {
  const [c] = await db.select({ id: cohort.id, name: cohort.name }).from(cohort).where(and(eq(cohort.orgId, orgId), eq(cohort.id, cohortId)));
  if (!c) return { state: "not-found" };
  const teams = await managerTeamIds(db, orgId, userId);
  const data = await counted(db, orgId, cohortId);
  if (!coversTeams(data.people, teams)) return { state: "not-found" };
  // Known to the manager: reports shared with them, and their own 360 if they are on the people list.
  const known = await peopleSharedWith(db, orgId, userId);
  const [self] = await db
    .select({ id: person.id })
    .from(person)
    .innerJoin(user, sql`lower(${user.email}) = lower(${person.email})`)
    .where(and(eq(person.orgId, orgId), eq(user.id, userId)));
  if (self) known.add(self.id);
  const people = data.people.filter((p) => !known.has(p.personId));
  const r = await rollupOf(db, orgId, c, { members: people.length, people });
  if (r.state !== "ready") return r.state === "not-found" ? r : { state: "unavailable", name: c.name };
  const change: CohortChange = r.change.state === "too-few" || r.change.state === "withheld" ? { state: "unavailable" } : r.change;
  return { ...r, members: r.people, responses: null, change };
}
