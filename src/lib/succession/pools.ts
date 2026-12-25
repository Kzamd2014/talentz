/** Talent pool figures, shared by the server and the browser (no database imports). Plain counting: facts about a pool, never advice about a person. */
import { type Readiness } from "./readiness";

export const POOL_NAME_MAX = 120;
export const POOL_PURPOSE_MAX = 500;
export const POOL_NOTE_MAX = 500;
export const READY_AIM_MAX = 99;

export type PoolCounts = Record<Readiness, number> & { people: number };

export function countPool(members: { readiness: Readiness }[]): PoolCounts {
  const n = (r: Readiness) => members.filter((m) => m.readiness === r).length;
  return { people: members.length, ready_now: n("ready_now"), one_to_two_years: n("one_to_two_years"), three_plus_years: n("three_plus_years") };
}

/** A pool is thin when fewer people are ready now than the practitioner is aiming for. */
export function isThin(counts: PoolCounts, readyAim: number): boolean {
  return counts.ready_now < readyAim;
}

/** Why a pool is thin, or that it isn't, in a sentence. */
export function coverSentence(counts: PoolCounts, readyAim: number): string {
  if (!counts.people) return `No one is in this pool yet. The aim is ${readyAim} ready now.`;
  if (!isThin(counts, readyAim)) return `${counts.ready_now} ready now, which meets the aim of ${readyAim}.`;
  const short = readyAim - counts.ready_now;
  const next = counts.one_to_two_years
    ? ` ${counts.one_to_two_years} more ${counts.one_to_two_years === 1 ? "is" : "are"} ready in 1-2 years.`
    : " No one is ready in 1-2 years.";
  return `${counts.ready_now || "No one"} ready now, ${short} short of the aim of ${readyAim}.${next}`;
}

export function poolsSummary(pools: { counts: PoolCounts; readyAim: number }[]) {
  return { pools: pools.length, thin: pools.filter((p) => isThin(p.counts, p.readyAim)).length };
}
