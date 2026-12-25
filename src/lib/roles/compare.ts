/** Comparing two roles: plain arithmetic on what each asks for. Facts about jobs, never about a person. */
import { competencyKey, levelLabel, type RoleCompetency } from "./profiles";

export type Difference = "higher" | "new" | "same" | "lower" | "gone";
export type ComparedCompetency = {
  key: string;
  name: string;
  /** Level in the first role, or null if it doesn't ask for this. */
  from: number | null;
  to: number | null;
  difference: Difference;
  /** What it looks like in the second role, or the first if only that one asks for it. */
  looksLike: string;
};

const ORDER: Difference[] = ["higher", "new", "same", "lower", "gone"];

function differenceOf(from: number | null, to: number | null): Difference {
  if (to === null) return "gone";
  if (from === null) return "new";
  return to > from ? "higher" : to < from ? "lower" : "same";
}

/** Every competency in either role: what asks for more first, the biggest step at the top. */
export function compareRoles(from: RoleCompetency[], to: RoleCompetency[]): ComparedCompetency[] {
  const first = new Map(from.map((c) => [competencyKey(c.name), c]));
  const second = new Map(to.map((c) => [competencyKey(c.name), c]));
  const rows = [...new Set([...second.keys(), ...first.keys()])].map((key): ComparedCompetency => {
    const a = first.get(key);
    const b = second.get(key);
    const [x, y] = [a?.level ?? null, b?.level ?? null];
    return { key, name: (b ?? a)!.name, from: x, to: y, difference: differenceOf(x, y), looksLike: (b ?? a)!.looksLike };
  });
  const step = (r: ComparedCompetency) => (r.to ?? 0) - (r.from ?? 0);
  return rows.sort((a, b) => ORDER.indexOf(a.difference) - ORDER.indexOf(b.difference) || step(b) - step(a));
}

const levels = (n: number) => `${n} ${n === 1 ? "level" : "levels"}`;

/** "2 levels higher", "New in this role"... */
export function differenceText(r: ComparedCompetency): string {
  if (r.difference === "new") return "New";
  if (r.difference === "gone") return "No longer needed";
  if (r.difference === "same") return "Same level";
  return `${levels(Math.abs(r.to! - r.from!))} ${r.difference}`;
}

/** The comparison in a sentence. */
export function comparisonSummary(rows: ComparedCompetency[], from: string, to: string): string {
  const n = (d: Difference) => rows.filter((r) => r.difference === d).length;
  const parts = [
    n("higher") ? `asks for a higher level in ${n("higher")}` : "",
    n("new") ? `adds ${n("new")}` : "",
    n("same") ? `keeps ${n("same")} at the same level` : "",
    n("lower") ? `asks for a lower level in ${n("lower")}` : "",
    n("gone") ? `doesn't ask for ${n("gone")}` : "",
  ].filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `Of ${rows.length} ${rows.length === 1 ? "competency" : "competencies"} in either role, ${to} ${list}, compared with ${from}.`;
}

/** The note on a development goal. The person reads it on their plan. */
export function goalReason(role: string, c: RoleCompetency): string {
  return `${role} asks for level ${levelLabel(c.level)}.${c.looksLike ? ` What that looks like: ${c.looksLike}` : ""}`;
}
