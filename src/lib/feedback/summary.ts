/**
 * A plain-language summary of a 360 report (Release 4 task 14). The bundled
 * version is written from the report's figures with fixed sentences, so it
 * works with no AI key. The AI version (src/lib/ai/write.ts) gets only what
 * `summaryInput` returns: competency names with rounded all-rater averages,
 * the person's own rating and target, and keyword theme names with counts.
 * Never names, emails, rater groups or comments. Pure; no database.
 */
import type { FeedbackReport } from "./report";

export type SummaryInput = {
  competencies: { name: string; raters: number | null; self: number | null; target: number | null }[];
  strengths: string[];
  gaps: string[];
  blindSpots: { name: string; direction: "higher" | "lower" }[];
  themes: { name: string; count: number | null }[];
};

const round = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** What a summary may be built from. `hide` takes names out of free text (competency and theme names). */
export function summaryInput(report: FeedbackReport, themes: { name: string; count: number | null }[], hide: (s: string) => string = (s) => s): SummaryInput {
  return {
    competencies: report.rows.map((r) => ({ name: hide(r.name), raters: round(r.all), self: round(r.self), target: round(r.target) })),
    strengths: report.strengths.map((r) => hide(r.name)),
    gaps: report.gaps.map((r) => hide(r.name)),
    blindSpots: report.blindSpots.map((b) => ({ name: hide(b.row.name), direction: b.direction })),
    themes: themes.map((t) => ({ name: hide(t.name), count: t.count })),
  };
}

const list = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** The summary Talentz writes itself, from the same input the AI would get. */
export function bundledSummary(input: SummaryInput): string[] {
  const out: string[] = [];
  out.push(
    input.strengths.length
      ? `Raters rated ${list(input.strengths)} highest.`
      : "No competency stood out as a clear strength: none averaged 3.5 or more across raters.",
  );
  if (input.gaps.length) out.push(`The biggest gaps against the target level are in ${list(input.gaps)}.`);
  const higher = input.blindSpots.filter((b) => b.direction === "higher").map((b) => b.name);
  const lower = input.blindSpots.filter((b) => b.direction === "lower").map((b) => b.name);
  if (higher.length) out.push(`They rated themselves higher than raters did on ${list(higher)}: worth talking through what raters may be seeing.`);
  if (lower.length) out.push(`They rated themselves lower than raters did on ${list(lower)}: raters see more strength here than they do.`);
  if (input.themes.length) out.push(`Common themes in the comments: ${list(input.themes.map((t) => t.name.toLowerCase()))}.`);
  out.push("Use this as a starting point for a conversation, not a verdict.");
  return out;
}
