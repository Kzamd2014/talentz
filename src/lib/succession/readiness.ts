/** Successor readiness, shared by the server and the browser (no database imports). */
export const READINESS = ["ready_now", "one_to_two_years", "three_plus_years"] as const;
export type Readiness = (typeof READINESS)[number];
export const READINESS_LABELS: Record<Readiness, string> = {
  ready_now: "Ready now",
  one_to_two_years: "Ready in 1-2 years",
  three_plus_years: "Ready in 3+ years",
};

export type Bench = { readyNow: number; readyLater: number };

export function benchOf(rows: { readiness: Readiness }[]): Bench {
  const readyNow = rows.filter((r) => r.readiness === "ready_now").length;
  return { readyNow, readyLater: rows.length - readyNow };
}
