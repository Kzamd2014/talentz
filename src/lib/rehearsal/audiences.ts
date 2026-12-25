/**
 * Who a rehearsal is for, worked out from the readiness view (already past
 * the anonymity floor) and the stakeholder map. Pure functions. Groups whose
 * results are hidden are never used, and nothing here is sent to the AI.
 */
import { needsWinningOver } from "@/lib/changes/plan";
import type { ReadinessView } from "@/lib/readiness/view";
import { type Audience, type Concern, CONCERNS, concernFor } from "./concerns";

/** At or above this, an area counts as ready (the readiness view's rule). */
const READY = 4;
const PER_AUDIENCE = 2;

type Scored = { concern: Concern; area: string; score: number };

/** The weakest one or two concerns: those under "ready", or the single lowest when all are ready. */
export function weakest(areas: { name: string; score: number | null }[]): Scored[] {
  const byConcern = new Map<Concern, Scored>();
  for (const a of areas) {
    const concern = concernFor(a.name);
    if (!concern || a.score === null) continue;
    const seen = byConcern.get(concern);
    if (!seen || a.score < seen.score) byConcern.set(concern, { concern, area: a.name, score: a.score });
  }
  const sorted = [...byConcern.values()].sort((a, b) => a.score - b.score || CONCERNS.indexOf(a.concern) - CONCERNS.indexOf(b.concern));
  const low = sorted.filter((s) => s.score < READY).slice(0, PER_AUDIENCE);
  return low.length ? low : sorted.slice(0, 1);
}

const basis = (who: string, low: Scored[]) => `${who}: ${low.map((l) => `${l.area} ${l.score.toFixed(2)}`).join(", ")}`;
const list = (names: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);

export function audiencesFrom(
  view: Pick<ReadinessView, "dimensions" | "heatmap"> | null,
  stakeholders: { influence: number; support: number }[],
): { audiences: Audience[]; hiddenGroups: boolean; oneToOne: boolean } {
  const audiences: Audience[] = [];

  // Groups with the same weakest concerns share one card, since the guesses would be the same.
  const cards = new Map<string, { names: string[]; concerns: Concern[]; basis: string[] }>();
  for (const row of view?.heatmap.rows ?? []) {
    if (!row.shown) continue;
    const low = weakest(view!.heatmap.dimensions.map((name, n) => ({ name, score: row.scores[n] })));
    if (!low.length) continue;
    const key = low.map((l) => l.concern).sort().join();
    const card = cards.get(key) ?? { names: [], concerns: low.map((l) => l.concern), basis: [] };
    card.names.push(row.group);
    card.basis.push(basis(row.group, low));
    cards.set(key, card);
  }
  for (const c of cards.values()) audiences.push({ title: list(c.names), concerns: c.concerns, basis: c.basis });

  if (!audiences.length) {
    const low = weakest(view?.dimensions ?? []);
    if (low.length) audiences.push({ title: "Everyone who answered", concerns: low.map((l) => l.concern), basis: [basis("Overall", low)] });
    else audiences.push({ title: "People hearing this for the first time", concerns: [...CONCERNS], basis: [] });
  }

  // Doubters are a kind of audience only when there are at least two: with
  // one, the guess would be about a real person.
  const doubters = stakeholders.filter(needsWinningOver).length;
  if (doubters >= 2) {
    audiences.push({
      title: "Influential people with doubts",
      concerns: ["leadership", "belief"],
      basis: [`${doubters} people or roles on your stakeholder map have high influence and low support`],
    });
  }
  return { audiences, hiddenGroups: (view?.heatmap.rows ?? []).some((r) => !r.shown), oneToOne: doubters === 1 };
}
