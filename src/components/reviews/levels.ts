/** Words for a placement, for tables and screen readers. Pure; safe for the browser. */
type Level = "low" | "medium" | "high";
const WORD: Record<Level, string> = { low: "Low", medium: "Medium", high: "High" };

export function placementText(p: { performance: Level | null; potential: Level | null }): string {
  if (!p.performance && !p.potential) return "Not placed";
  return `${p.performance ? WORD[p.performance] : "–"} performance, ${p.potential ? WORD[p.potential] : "–"} potential`;
}
