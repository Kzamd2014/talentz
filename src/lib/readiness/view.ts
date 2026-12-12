/**
 * The readiness view of an assessment, built only from what getResults
 * returned, so the 5-response floor, the statement floor and the group
 * subtraction rules all carry over unchanged. Nothing here reads responses.
 */
import type { Results } from "@/lib/data/results";

type Ready = Extract<Results, { state: "ready" }>;

export type ReadinessLevel = "ready" | "getting-there" | "not-ready";

/** Plain words for a 1 to 5 readiness score. */
export function readinessLevel(score: number | null): ReadinessLevel | null {
  if (score === null) return null;
  if (score >= 4) return "ready";
  if (score >= 3) return "getting-there";
  return "not-ready";
}

export const LEVEL_WORDS: Record<ReadinessLevel, string> = {
  ready: "Ready",
  "getting-there": "Getting there",
  "not-ready": "Not ready yet",
};

export type Dimension = { name: string; score: number | null; target: number | null; gap: number | null };

export type HeatmapRow = { group: string; shown: true; scores: (number | null)[] } | { group: string; shown: false };

export type ReadinessView = {
  responses: number;
  overall: number | null;
  /** Lowest first; dimensions with no score (too few ratings) last. */
  dimensions: Dimension[];
  heatmap: { dimensions: string[]; rows: HeatmapRow[] };
};

export function readinessView(results: Ready): ReadinessView {
  const comps = results.scores.competencies.filter((c) => c.items.length > 0);
  const dimensions = comps
    .map((c) => ({ name: c.name, score: c.mean, target: c.target, gap: c.gap }))
    .sort((a, b) => (a.score ?? Infinity) - (b.score ?? Infinity) || a.name.localeCompare(b.name));
  const names = comps.map((c) => c.name);
  const rows: HeatmapRow[] = results.groups.map((g) => {
    if (!g.shown) return { group: g.name, shown: false };
    const byName = new Map(g.scores.competencies.map((c) => [c.name, c.mean]));
    return { group: g.name, shown: true, scores: names.map((n) => byName.get(n) ?? null) };
  });
  return {
    responses: results.responses,
    overall: results.scores.overall.mean,
    dimensions,
    heatmap: { dimensions: names, rows },
  };
}
