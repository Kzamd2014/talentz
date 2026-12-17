/**
 * The nine boxes of a talent review (Release 4 task 11). Talentz's own
 * wording, approved by Kelly on Dec 17, 2026; CC BY 4.0 like the bundled
 * templates. Performance runs across (low, medium, high); potential runs up.
 * A placement describes where someone is at this review, not who they are.
 * Pure; safe for the browser.
 */
export type Level = "low" | "medium" | "high";
export type BoxNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type Box = { box: BoxNumber; performance: Level; potential: Level; name: string; meaning: string; nextStep: string };

export const POTENTIAL_MEANING = "How ready they are to grow into a bigger or broader role in the next two years.";

export const BOXES: readonly Box[] = [
  { box: 1, performance: "high", potential: "high", name: "Ready for more", meaning: "Strong results now, and clear signs they can take on a much bigger role.", nextStep: "Plan a stretch assignment or a broader role in the next 12 months." },
  { box: 2, performance: "medium", potential: "high", name: "Growing fast", meaning: "Clear capacity to grow; results are solid and still building.", nextStep: "Focus development on the one or two gaps that hold their results back." },
  { box: 3, performance: "low", potential: "high", name: "Untapped", meaning: "Real signs of capacity, but the results aren't there yet, often because of a new role, unclear expectations or a poor fit.", nextStep: "Find out what's in the way and agree a short plan with a check-in date." },
  { box: 4, performance: "high", potential: "medium", name: "Strong contributor", meaning: "Excellent results; likely to grow in their role more than move up for now.", nextStep: "Widen their scope or deepen their expertise, and recognize their impact." },
  { box: 5, performance: "medium", potential: "medium", name: "Steady core", meaning: "Reliable in their role and still developing.", nextStep: "Keep one development goal live and talk about where they want to grow." },
  { box: 6, performance: "low", potential: "medium", name: "Needs support", meaning: "Results below what the role needs, with room to grow.", nextStep: "Make expectations clear and agree the support they need, with a review date." },
  { box: 7, performance: "high", potential: "low", name: "Trusted expert", meaning: "Excellent in their current role, where they add most value right now.", nextStep: "Keep them engaged, and ask them to share their expertise with others." },
  { box: 8, performance: "medium", potential: "low", name: "Solid in role", meaning: "Meets what the role needs today.", nextStep: "Keep their skills current and ask what motivates them." },
  { box: 9, performance: "low", potential: "low", name: "Off track", meaning: "Results and growth are both below what the role needs right now.", nextStep: "Have an honest conversation, agree a clear improvement plan, and consider whether another role would fit better." },
];

const RANK: Record<Level, number> = { low: 0, medium: 1, high: 2 };
const WORD: Record<Level, string> = { low: "low", medium: "medium", high: "high" };

/** The box for a placement, or null if it isn't fully placed. */
export function boxOf(p: { performance: Level | null; potential: Level | null }): Box | null {
  if (!p.performance || !p.potential) return null;
  return BOXES.find((b) => b.performance === p.performance && b.potential === p.potential) ?? null;
}

export function boxByNumber(n: unknown): Box | null {
  return BOXES.find((b) => String(b.box) === String(n)) ?? null;
}

/** "Box 1, Ready for more: high performance, high potential", for headings and screen readers. */
export function boxLabel(b: Box): string {
  return `Box ${b.box}, ${b.name}: ${WORD[b.performance]} performance, ${WORD[b.potential]} potential`;
}

/** The boxes in grid order: rows from high potential down, columns from low performance across. */
export const GRID_ROWS: BoxNumber[][] = [
  [3, 2, 1],
  [6, 5, 4],
  [9, 8, 7],
];

export type Movement = "up" | "down" | "same" | "mixed" | "new";

/** How someone moved since the last review: up or down on both axes together, the same, mixed, or new (not placed before). */
export function movementOf(before: Box | null, now: Box): Movement {
  if (!before) return "new";
  const perf = RANK[now.performance] - RANK[before.performance];
  const pot = RANK[now.potential] - RANK[before.potential];
  if (perf === 0 && pot === 0) return "same";
  if (perf >= 0 && pot >= 0) return "up";
  if (perf <= 0 && pot <= 0) return "down";
  return "mixed";
}

export const MOVEMENT_TEXT: Record<Movement, string> = {
  up: "Moved up",
  down: "Moved down",
  same: "No change",
  mixed: "Moved across",
  new: "New this review",
};
