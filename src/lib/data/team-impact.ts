/**
 * Impact over time for a manager's own teams (Release 5 task 7).
 *
 * Built only from the team figures the manager already sees on each finished
 * survey's results page (teamSnapshot): frozen, worked out once per round,
 * and checked with teamsToShow against all of the organization's teams, so
 * the floor and the subtraction rule hold whichever teams a manager has. A
 * round where a team wasn't shown is counted in `hidden` for that team and
 * says nothing about why. No figure is combined across teams or rounds, so
 * there is nothing new to log or check here: a trend is the same figures as
 * the results pages, put side by side.
 *
 * Managers get survey averages and section averages only: never adoption,
 * 360s, talent reviews, succession, response counts or comments. Every
 * function takes the manager's own user id and organization id from the
 * session.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment } from "@/db/schema";
import { round2 } from "@/lib/scoring/score";
import type { ImpactPoint, ImpactSeries } from "./impact";
import { managerTeams, teamAssessments, teamSnapshot } from "./team-results";

export type TeamImpact = { teamId: string; name: string; series: ImpactSeries[]; hidden: number };

export async function getTeamImpact(db: Db, orgId: string, userId: string, filter: { from?: Date | null } = {}): Promise<TeamImpact[]> {
  const teams = await managerTeams(db, orgId, userId);
  if (!teams.length) return [];
  const listed = await teamAssessments(db, orgId, userId);
  const all = await db
    .select({ id: assessment.id, parent: assessment.parentAssessmentId })
    .from(assessment)
    .where(eq(assessment.orgId, orgId));
  const parents = new Map(all.map((a) => [a.id, a.parent]));
  const rootOf = (id: string) => {
    let at = id;
    const seen = new Set<string>();
    while (parents.get(at) && !seen.has(at)) {
      seen.add(at);
      at = parents.get(at)!;
    }
    return at;
  };

  const meta = listed.length
    ? await db
        .select({ id: assessment.id, name: assessment.name, round: assessment.round, roundLabel: assessment.roundLabel, frozenAt: assessment.resultsFrozenAt })
        .from(assessment)
        .where(and(eq(assessment.orgId, orgId), inArray(assessment.id, listed.map((a) => a.id))))
    : [];
  const rounds = meta
    .filter((m): m is typeof m & { frozenAt: Date } => m.frozenAt !== null && (!filter.from || m.frozenAt >= filter.from))
    .sort((a, b) => a.frozenAt.getTime() - b.frozenAt.getTime());

  const snapshots = new Map<string, Awaited<ReturnType<typeof teamSnapshot>>>();
  for (const r of rounds) snapshots.set(r.id, await teamSnapshot(db, orgId, r.id));

  const chains = new Map<string, typeof rounds>();
  for (const r of rounds) {
    const root = rootOf(r.id);
    chains.set(root, [...(chains.get(root) ?? []), r]);
  }
  // A rerun can be frozen before the round it follows (results freeze at their first read), so go by round.
  for (const chain of chains.values()) chain.sort((a, b) => a.round - b.round);

  return teams.map((t) => {
    let hidden = 0;
    const series: ImpactSeries[] = [];
    for (const [root, chain] of chains) {
      const points: ImpactPoint[] = [];
      const parts = new Map<string, ImpactPoint[]>();
      for (const r of chain) {
        const figures = snapshots.get(r.id)?.teams[t.id];
        if (!figures) {
          hidden += 1;
          continue;
        }
        const base = { sourceId: r.id, label: r.roundLabel ?? r.name, at: r.frozenAt.toISOString() };
        if (figures.scores.overall.mean !== null) points.push({ ...base, value: round2(figures.scores.overall.mean) });
        for (const c of figures.scores.competencies) {
          if (c.mean === null || c.items.length === 0) continue;
          parts.set(c.name, [...(parts.get(c.name) ?? []), { ...base, value: round2(c.mean) }]);
        }
      }
      if (!points.length) continue;
      const latest = chain[chain.length - 1];
      series.push({
        key: `team:${t.id}:${root}`,
        kind: "survey",
        title: latest.name,
        unit: "score",
        href: `/manager/results/${latest.id}`,
        changeId: null,
        target: null,
        points,
        parts: [...parts].map(([name, pts]) => ({ name, points: pts })),
      });
    }
    return { teamId: t.id, name: t.name, series, hidden };
  });
}
