import type { CompetencyScore } from "@/lib/scoring/score";

/** A piece of the report's headline sentence; strong pieces are shown in bold. */
export type SummaryPart = { text: string; strong?: boolean };

const two = (n: number) => n.toFixed(2);

function list(names: string[]): string {
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The headline of a report in plain words, built only from figures the
 * results page already shows (so it respects the same anonymity floor).
 */
export function reportSummary({
  responses,
  overall,
  competencies,
  label,
  change,
}: {
  responses: number;
  overall: number | null;
  competencies: CompetencyScore[];
  /** "competency" or "theme". */
  label: string;
  /** Change in the overall score since the earlier round, when both rounds can be shown. */
  change?: { by: number | null; round: number } | null;
}): SummaryPart[] {
  const parts: SummaryPart[] = [{ text: `${responses} ${responses === 1 ? "person" : "people"} answered.`, strong: true }];

  if (overall !== null) {
    parts.push({ text: ` The overall score is ${two(overall)} out of 5` });
    if (change && change.by !== null) {
      if (change.by === 0) parts.push({ text: `, the same as round ${change.round}` });
      else {
        parts.push({ text: ", " });
        parts.push({ text: `${change.by > 0 ? "up" : "down"} ${two(Math.abs(change.by))}`, strong: true });
        parts.push({ text: ` since round ${change.round}` });
      }
    }
    parts.push({ text: "." });
  }

  const withTargets = competencies.filter((c) => c.gap !== null);
  if (withTargets.length) {
    const met = withTargets.filter((c) => c.gap! <= 0);
    const below = withTargets.filter((c) => c.gap! > 0).sort((a, b) => b.gap! - a.gap! || a.name.localeCompare(b.name));
    if (met.length === withTargets.length) {
      parts.push({ text: ` Every ${label} is at or above its target.` });
    } else {
      if (met.length > 0 && met.length <= 2) {
        parts.push({ text: ` ${list(met.map((c) => c.name))} ${met.length === 1 ? "is" : "are"} at or above target.` });
      } else if (met.length > 2) {
        parts.push({ text: ` ${met.length} of ${withTargets.length} are at or above target.` });
      }
      parts.push({ text: " " });
      parts.push({ text: `${below[0].name} has the largest gap`, strong: true });
      parts.push({ text: ` (${two(below[0].gap!)} below target).` });
    }
  }
  return parts;
}
