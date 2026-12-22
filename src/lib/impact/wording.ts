/**
 * The impact dashboard's words (Release 5 task 6), approved by Kelly on
 * Dec 22, 2026 (/mnt/project-files/release-5/impact-wording-draft.md).
 * Pure; safe for the browser. Scores are averages on the 1 to 5 scale with
 * two decimals; a change smaller than 0.10 reads as "held steady".
 */
import type { ImpactPoint, ImpactSeries } from "@/lib/data/impact";

export const STEADY = 0.1;

const two = (n: number) => n.toFixed(2);
const month = (iso: string) => new Date(iso).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });
/** Adoption values: "72%" or "1,200 logins". */
export const valueText = (n: number, unit: string | null | undefined) =>
  unit === "%" ? `${n.toLocaleString("en", { maximumFractionDigits: 1 })}%` : `${n.toLocaleString("en", { maximumFractionDigits: 1 })}${unit ? ` ${unit}` : ""}`;
/** A share as "3 in 10". */
export const inTen = (share: number) => `${Math.round(share * 10)} in 10`;

export type Moved = { key: string; text: string; href: string; size: number };
export type Card = { key: string; text: string; href: string };

const ends = (points: ImpactPoint[]) => ({ first: points[0], last: points[points.length - 1] });
const delta = (points: ImpactPoint[]) => {
  const { first, last } = ends(points);
  return Math.round((last.value - first.value) * 100) / 100;
};
const steady = (d: number) => Math.abs(d) < STEADY;

/** One figure as it reads in a table or a chart summary. */
export function pointText(series: ImpactSeries, value: number): string {
  if (series.unit === "share") return inTen(value);
  if (series.unit === "value") return valueText(value, series.valueUnit);
  if (series.unit === "roles") return String(value);
  return two(value);
}

/** "Engagement survey average by round: 3.40 in March 2026, 3.80 in November 2026." */
export function chartSummary(series: ImpactSeries): string {
  const what = series.kind === "survey" ? `${series.title} average` : series.title;
  return `${what} by round: ${series.points.map((p) => `${pointText(series, p.value)} in ${series.kind === "cohort" || series.kind === "review" ? p.label : month(p.at)}`).join(", ")}.`;
}

/** Whether a series has change to show: two rounds or more. */
export const hasChange = (s: ImpactSeries) => s.points.length >= 2;

/** "What moved", biggest change first. Scores come first, ordered by size of change. */
export function whatMoved(series: ImpactSeries[]): Moved[] {
  const out: Moved[] = [];
  for (const s of series) {
    const { first, last } = ends(s.points);
    const d = s.points.length >= 2 ? delta(s.points) : 0;
    const between = s.points.length >= 2 ? `between ${month(first.at)} and ${month(last.at)}` : "";
    if (s.kind === "survey" && s.points.length >= 2) {
      const text = steady(d)
        ? `**${s.title}** held steady at about ${two(last.value)} ${between}.`
        : d > 0
          ? `**${s.title}** rose from ${two(first.value)} to ${two(last.value)} (+${two(d)}) ${between}.`
          : `**${s.title}** fell from ${two(first.value)} to ${two(last.value)} (\u2212${two(-d)}) ${between}.`;
      out.push({ key: s.key, text, href: s.href, size: Math.abs(d) });
      const theme = (s.parts ?? [])
        .filter((p) => p.points.length >= 2)
        .map((p) => ({ name: p.name, d: delta(p.points) }))
        .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
      if (theme && !steady(theme.d)) {
        out.push({
          key: `${s.key}:theme`,
          text: `**${theme.name}** in ${s.title} moved most, ${theme.d > 0 ? "up" : "down"} ${two(Math.abs(theme.d))} since ${month(first.at)}.`,
          href: s.href,
          size: Math.abs(theme.d),
        });
      }
    } else if (s.kind === "readiness" && s.points.length >= 2) {
      const rounds = `between the ${month(first.at)} and ${month(last.at)} rounds`;
      const text = steady(d)
        ? `Readiness for **${s.title}** held steady at about ${two(last.value)} ${rounds}.`
        : `Readiness for **${s.title}** ${d > 0 ? "rose" : "fell"} from ${two(first.value)} to ${two(last.value)} ${rounds}.`;
      out.push({ key: s.key, text, href: s.href, size: Math.abs(d) });
    } else if (s.kind === "cohort" && s.points.length >= 2) {
      const text = steady(d)
        ? `Across **${s.title}**, average 360 scores held steady at about ${two(last.value)} between rounds.`
        : `Across **${s.title}**, average 360 scores ${d > 0 ? "rose" : "fell"} from ${two(first.value)} to ${two(last.value)} between rounds.`;
      out.push({ key: s.key, text, href: s.href, size: Math.abs(d) });
    }
  }
  out.sort((a, b) => b.size - a.size);

  // Then adoption, talent reviews and bench strength, which aren't on the 1 to 5 scale.
  for (const s of series) {
    const { first, last } = ends(s.points);
    if (s.kind === "adoption" && s.target !== null) {
      if (last.value >= s.target) {
        out.push({ key: s.key, text: `**${s.title}** reached its target of ${valueText(s.target, s.valueUnit)} in ${month(last.at)}.`, href: s.href, size: 0 });
      } else {
        const since = s.points.length >= 2 ? `, ${last.value >= first.value ? "up" : "down"} from ${valueText(first.value, s.valueUnit)} in ${month(first.at)}` : "";
        out.push({ key: s.key, text: `**${s.title}** is at ${valueText(last.value, s.valueUnit)} against a target of ${valueText(s.target, s.valueUnit)}${since}.`, href: s.href, size: 0 });
      }
    } else if (s.kind === "review" && s.points.length >= 2) {
      const before = s.points[s.points.length - 2];
      const same = inTen(before.value) === inTen(last.value);
      const how = same ? `the same as in ${before.label}` : `${last.value > before.value ? "up" : "down"} from ${inTen(before.value)} in ${before.label}`;
      out.push({ key: s.key, text: `In **${last.label}**, ${inTen(last.value)} people were placed in the top row of the 9-box, ${how}.`, href: s.href, size: 0 });
    } else if (s.kind === "bench" && s.target !== null) {
      const since = s.points.length >= 2 && first.value !== last.value ? `, ${last.value > first.value ? "up" : "down"} from ${first.value} in ${month(first.at)}` : "";
      out.push({ key: s.key, text: `${last.value} of ${s.target} key roles have a successor ready now${since}.`, href: s.href, size: 0 });
      if (s.noSuccessor) {
        out.push({ key: `${s.key}:gap`, text: `${s.noSuccessor} key ${s.noSuccessor === 1 ? "role has" : "roles have"} no successor named yet.`, href: s.href, size: 0 });
      }
    }
  }
  return out;
}

/** Headline cards: the biggest score changes, bench strength and adoption, at most four. */
export function headlineCards(series: ImpactSeries[]): Card[] {
  const scored = series
    .filter((s) => (s.kind === "survey" || s.kind === "readiness" || s.kind === "cohort") && hasChange(s))
    .sort((a, b) => Math.abs(delta(b.points)) - Math.abs(delta(a.points)));
  const cards: Card[] = scored.slice(0, 2).map((s) => {
    const d = delta(s.points);
    const since = s.kind === "cohort" ? "the previous round" : month(s.points[0].at);
    const title = s.kind === "readiness" ? `Readiness for ${s.title}` : s.title;
    const text = steady(d) ? `${title} steady since ${since}` : `${title} ${d > 0 ? "up" : "down"} ${two(Math.abs(d))} since ${since}`;
    return { key: s.key, text, href: s.href };
  });
  const bench = series.find((s) => s.kind === "bench" && s.target !== null);
  if (bench) cards.push({ key: bench.key, text: `${ends(bench.points).last.value} of ${bench.target} key roles have a successor ready now`, href: bench.href });
  const adoption = series.find((s) => s.kind === "adoption" && s.target !== null);
  if (adoption && adoption.target !== null) {
    cards.push({ key: adoption.key, text: `${adoption.title}: ${valueText(ends(adoption.points).last.value, adoption.valueUnit)} of the ${valueText(adoption.target, adoption.valueUnit)} target`, href: adoption.href });
  }
  return cards.slice(0, 4);
}

export const HIDDEN_NOTE =
  "Some figures aren't shown because fewer than 5 people answered, or because showing them for this team could reveal how a few people answered.";
export const EMPTY_NOTE =
  "Impact shows change over time, so it needs at least two rounds of something: a survey run again, two readiness rounds, or a second talent review. Once you have them, what moved will show here.";
