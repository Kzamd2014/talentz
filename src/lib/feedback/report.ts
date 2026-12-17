/**
 * The person's 360 report in plain language, worked out from the figures
 * get360Results already decided may be shown. Nothing here reads answers.
 */
import type { FeedbackResults } from "@/lib/data/feedback-results";
import type { Scores } from "@/lib/scoring/score";

type Ready = Extract<FeedbackResults, { state: "ready" }>;

export type ReportRow = {
  competencyId: string;
  name: string;
  self: number | null;
  all: number | null;
  target: number | null;
  /** Target minus all raters' average (positive: below target). */
  gap: number | null;
  /** Each shown group's average, in the order of `groups`. */
  groups: (number | null)[];
};

export type FeedbackReport = {
  groups: string[];
  rows: ReportRow[];
  /** Highest rated by all raters, up to 3, at 3.5 or above. */
  strengths: ReportRow[];
  /** Furthest below target, up to 3. */
  gaps: ReportRow[];
  /** Where the person's own rating differs from all raters' by 0.75 or more. */
  blindSpots: { row: ReportRow; direction: "higher" | "lower" }[];
};

const STRENGTH_FROM = 3.5;
const DIFFERENCE = 0.75;

const meanOf = (scores: Scores | null, id: string) => scores?.competencies.find((c) => c.competencyId === id)?.mean ?? null;

export function buildReport(results: Ready): FeedbackReport {
  const rows: ReportRow[] = results.all.competencies
    .filter((c) => c.items.length > 0)
    .map((c) => ({
      competencyId: c.competencyId,
      name: c.name,
      self: meanOf(results.self, c.competencyId),
      all: c.mean,
      target: c.target,
      gap: c.gap,
      groups: results.groups.map((g) => meanOf(g.scores, c.competencyId)),
    }));
  const strengths = rows
    .filter((r) => r.all !== null && r.all >= STRENGTH_FROM)
    .sort((a, b) => b.all! - a.all! || a.name.localeCompare(b.name))
    .slice(0, 3);
  const gaps = rows
    .filter((r) => r.gap !== null && r.gap > 0)
    .sort((a, b) => b.gap! - a.gap! || a.name.localeCompare(b.name))
    .slice(0, 3);
  const blindSpots = rows
    .filter((r) => r.self !== null && r.all !== null && Math.abs(r.self - r.all) >= DIFFERENCE)
    .map((row) => ({ row, direction: row.self! > row.all! ? ("higher" as const) : ("lower" as const) }));
  return { groups: results.groups.map((g) => g.label), rows, strengths, gaps, blindSpots };
}

/** A development goal from a 360 row: only all raters' average and the target, rounded to levels, nothing else. */
export function goalFromRow(row: ReportRow): { competency: string; currentLevel: number; targetLevel: number; why: string } | null {
  if (row.all === null) return null;
  const currentLevel = Math.min(5, Math.max(1, Math.round(row.all)));
  const targetLevel = row.target === null ? Math.min(5, currentLevel + 1) : Math.min(5, Math.max(1, Math.round(row.target)));
  // Only rounded levels carry over: the plan may be shared with a manager the report isn't shared with.
  return { competency: row.name, currentLevel, targetLevel, why: "From 360 feedback." };
}
