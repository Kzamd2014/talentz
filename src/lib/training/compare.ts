/**
 * Before and after a training program, from figures getResults already
 * released. Pure; no database, no responses, no counts per person.
 *
 * Each survey is one combined figure per statement. Nothing here matches a
 * person's answers across surveys: different people may have answered each
 * time, and the page says so. An area's score uses only the statements that
 * are worded the same and scored in every survey that asks about that area,
 * so a reworded or held-back statement can't look like a change.
 */
import type { Results } from "@/lib/data/results";
import { STEADY } from "@/lib/impact/wording";
import { mean, round2 } from "@/lib/scoring/score";
import type { PeopleStage } from "./stages";

type Ready = Extract<Results, { state: "ready" }>;
export type StageResults = { stage: PeopleStage; results: Ready };

export type Point = { stage: PeopleStage; score: number };
export type Area = {
  name: string;
  /** At least two, in order. */
  points: Point[];
  /** Last minus first. */
  change: number;
  /** Later minus right after, when both asked about this area. */
  since: number | null;
  /** Statements left out because they weren't the same, or weren't scored, every time. */
  leftOut: number;
};
export type AskedOnce = { name: string; stage: PeopleStage; score: number };
export type Comparison = {
  areas: Area[];
  /** Areas asked about in only one survey, such as what people thought of the program. */
  once: AskedOnce[];
  /** Areas asked about more than once with no statement in common. */
  notComparable: string[];
};

const key = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/** An area's statements in one survey: wording to score (null when held back). */
function statements(r: Ready, name: string): Map<string, number | null> | null {
  const area = r.scores.competencies.find((c) => key(c.name) === key(name) && c.items.length > 0);
  if (!area) return null;
  const words = new Map(r.items.map((i) => [i.id, key(i.text)]));
  return new Map(area.items.flatMap((i) => (words.has(i.itemId) ? [[words.get(i.itemId)!, i.mean] as const] : [])));
}

export function compareStages(surveys: StageResults[]): Comparison {
  const out: Comparison = { areas: [], once: [], notComparable: [] };
  const names = new Map<string, string>();
  for (const s of surveys) for (const c of s.results.scores.competencies) if (!names.has(key(c.name))) names.set(key(c.name), c.name);

  for (const name of names.values()) {
    const asked = surveys.flatMap((s) => {
      const found = statements(s.results, name);
      return found ? [{ stage: s.stage, results: s.results, found }] : [];
    });
    if (asked.length === 0) continue;
    if (asked.length === 1) {
      const score = asked[0].results.scores.competencies.find((c) => key(c.name) === key(name))!.mean;
      if (score !== null) out.once.push({ name, stage: asked[0].stage, score });
      continue;
    }
    const all = new Set(asked.flatMap((a) => [...a.found.keys()]));
    const same = [...all].filter((t) => asked.every((a) => typeof a.found.get(t) === "number"));
    if (same.length === 0) {
      out.notComparable.push(name);
      continue;
    }
    const points = asked.map((a) => ({ stage: a.stage, score: mean(same.map((t) => a.found.get(t)!))! }));
    const at = (stage: PeopleStage) => points.find((p) => p.stage === stage)?.score;
    const [after, later] = [at("after"), at("later")];
    out.areas.push({
      name,
      points,
      change: round2(points[points.length - 1].score - points[0].score),
      since: after !== undefined && later !== undefined ? round2(later - after) : null,
      leftOut: all.size - same.length,
    });
  }
  return out;
}

export type Direction = "up" | "down" | "steady";
export const direction = (change: number): Direction => (Math.abs(change) < STEADY ? "steady" : change > 0 ? "up" : "down");

/** "+0.62", "−0.20" or "0.00". */
export const signed = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n < 0 ? `\u2212${(-n).toFixed(2)}` : "0.00");

const WHEN: Record<PeopleStage, string> = { before: "before the program", after: "right after it", later: "some weeks later" };
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const areas = (n: number) => `${n} ${n === 1 ? "area" : "areas"}`;

/** One sentence for the top of the page. Says what moved, never why. */
export function headline(c: Comparison): string {
  const n = c.areas.length;
  if (n === 0) return "There is nothing to compare yet.";
  const up = c.areas.filter((a) => direction(a.change) === "up").length;
  const down = c.areas.filter((a) => direction(a.change) === "down").length;
  if (up === n) return n === 1 ? "Scores are higher than in the first survey." : `Scores are higher than in the first survey in all ${n} areas.`;
  if (down === n) return n === 1 ? "Scores are lower than in the first survey." : `Scores are lower than in the first survey in all ${n} areas.`;
  if (!up && !down) return "Scores are about the same as in the first survey.";
  const parts = [up ? `higher in ${up}` : "", down ? `lower in ${down}` : "", n - up - down ? `about the same in ${n - up - down}` : ""].filter(Boolean);
  return `Of ${areas(n)}, scores are ${list(parts)}.`;
}

/** What to notice, in plain sentences: the biggest move, then what dropped or held since the program ended. */
export function whatChanged(c: Comparison): string[] {
  const out: string[] = [];
  const biggest = [...c.areas].sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
  if (biggest && direction(biggest.change) !== "steady") {
    const [first, last] = [biggest.points[0], biggest.points[biggest.points.length - 1]];
    out.push(
      `${biggest.name} moved most: ${first.score.toFixed(2)} ${WHEN[first.stage]}, ${last.score.toFixed(2)} ${WHEN[last.stage]} (${signed(biggest.change)}).`,
    );
  }
  const tracked = c.areas.filter((a) => a.since !== null);
  const slipped = tracked.filter((a) => direction(a.since!) === "down");
  if (slipped.length) out.push(`Some weeks later, scores were lower than right after the program for: ${list(slipped.map((a) => a.name))}. A refresher or more help from managers may be worth trying there.`);
  else if (tracked.length) out.push("Scores held up after the program ended.");
  return out;
}

export const NOT_PROOF =
  "This shows what changed, not why. A higher score after a program doesn't prove the training caused it: other things may have changed at work too, and different people may have answered each time.";
export const SMALL_GROUPS = "When only a few people answer, small moves can happen by chance.";
