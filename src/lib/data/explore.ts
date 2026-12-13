/**
 * Figures for the interactive results view (docs/reports-plan.md, tasks 1-2).
 *
 * Everything here is cut down from getResults, the only results reader, so
 * the 5-response floor and the group subtraction rule hold. Nothing new is
 * computed from responses. On top of that:
 *
 * - Only groups getResults shows are offered, one at a time.
 * - A group view carries section averages only. Statement scores, rating
 *   spreads and "don't know" counts are for everyone only: per-group statement
 *   figures could be subtracted from the overall ones to reveal a small set.
 * - Earlier rounds are offered for comparison only when their own results are
 *   unlocked, and only rounds of the same assessment in the same organization.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment } from "@/db/schema";
import type { CompetencyScore, Scores } from "@/lib/scoring/score";
import { getResults, type Results } from "./results";

export type ExploreStatement = { id: string; text: string; mean: number | null; rated: number; suppressed: boolean };

export type ExploreSection = {
  id: string;
  name: string;
  target: number | null;
  mean: number | null;
  gap: number | null;
  /** Everyone view only. Always empty in a group view. */
  statements: ExploreStatement[];
};

export type ExploreView = {
  key: string;
  label: string;
  responses: number;
  overall: number | null;
  sections: ExploreSection[];
};

export type RoundFigures = {
  responses: number;
  overall: number | null;
  /** Section average by section name; rounds are matched by name. */
  sections: Record<string, number | null>;
};

export type ExploreRound = {
  id: string;
  round: number;
  /** Figures by view key ("everyone" or "group:<name>"), for views shown in that round. */
  views: Record<string, RoundFigures>;
};

export type ExploreData =
  | { state: "not-found" | "locked" }
  | {
      state: "ready";
      label: "competency" | "theme" | "section";
      round: number;
      views: ExploreView[];
      hiddenGroups: string[];
      /** Earlier rounds that can be compared with, latest first. */
      rounds: ExploreRound[];
      /** Earlier rounds whose results are still locked, so can't be compared with. */
      lockedRounds: number[];
    };

/** How many rounds back to look; far more than anyone runs. */
const MAX_ROUNDS = 50;

const withItems = (scores: Scores) => scores.competencies.filter((c) => c.items.length > 0);

const figures = (scores: Scores): RoundFigures => ({
  responses: scores.responses,
  overall: scores.overall.mean,
  sections: Object.fromEntries(withItems(scores).map((c) => [c.name, c.mean])),
});

function section(c: CompetencyScore, itemText?: Map<string, string>): ExploreSection {
  return {
    id: c.competencyId,
    name: c.name,
    target: c.target,
    mean: c.mean,
    gap: c.gap,
    statements: itemText
      ? c.items.map((i) => ({
          id: i.itemId,
          text: itemText.get(i.itemId) ?? "",
          mean: i.suppressed ? null : i.mean,
          rated: i.suppressed ? 0 : i.rated,
          suppressed: i.suppressed,
        }))
      : [],
  };
}

/** `results` may be passed when the caller already read them with getResults for the same assessment. */
export async function getExploreData(
  db: Db,
  orgId: string,
  assessmentId: string,
  read?: Results,
): Promise<ExploreData> {
  const results = read ?? (await getResults(db, orgId, assessmentId));
  if (results.state !== "ready") return { state: results.state };

  const itemText = new Map(results.items.map((i) => [i.id, i.text]));
  const everyone: ExploreView = {
    key: "everyone",
    label: "Everyone",
    responses: results.responses,
    overall: results.scores.overall.mean,
    sections: withItems(results.scores).map((c) => section(c, itemText)),
  };
  const groups: ExploreView[] = results.groups.flatMap((g) =>
    g.shown
      ? [
          {
            key: `group:${g.name}`,
            label: g.name,
            responses: g.scores.responses,
            overall: g.scores.overall.mean,
            sections: withItems(g.scores).map((c) => section(c)),
          },
        ]
      : [],
  );

  // Walk back through earlier rounds, in this organization only.
  const [current] = await db
    .select({ round: assessment.round, parentId: assessment.parentAssessmentId })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  const rounds: ExploreRound[] = [];
  const lockedRounds: number[] = [];
  const seen = new Set([assessmentId]);
  let parentId = current?.parentId ?? null;
  while (parentId && !seen.has(parentId) && seen.size <= MAX_ROUNDS) {
    seen.add(parentId);
    const [parent] = await db
      .select({ id: assessment.id, round: assessment.round, parentId: assessment.parentAssessmentId })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, parentId)));
    if (!parent) break;
    const earlier = await getResults(db, orgId, parent.id);
    if (earlier.state === "ready") {
      const views: Record<string, RoundFigures> = { everyone: figures(earlier.scores) };
      for (const g of earlier.groups) if (g.shown) views[`group:${g.name}`] = figures(g.scores);
      rounds.push({ id: parent.id, round: parent.round, views });
    } else {
      lockedRounds.push(parent.round);
    }
    parentId = parent.parentId;
  }

  return {
    state: "ready",
    label: results.sectionLabel,
    round: current?.round ?? 1,
    views: [everyone, ...groups],
    hiddenGroups: results.groups.filter((g) => !g.shown).map((g) => g.name),
    rounds,
    lockedRounds,
  };
}
