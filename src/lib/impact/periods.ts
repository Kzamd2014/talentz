/** The periods the impact dashboard and its share links can show. */
export const PERIODS = [
  { value: "6", label: "Last 6 months", months: 6 },
  { value: "12", label: "Last 12 months", months: 12 },
  { value: "24", label: "Last 2 years", months: 24 },
  { value: "all", label: "All time", months: null },
] as const;

export type Period = (typeof PERIODS)[number];

/** The chosen period, or the last 12 months. */
export const periodFor = (value: string | null | undefined): Period => PERIODS.find((p) => p.value === value) ?? PERIODS[1];

/** The start of a period that ends at `now`. */
export function periodStart(months: number | null, now = new Date()): Date | null {
  return months ? new Date(now.getTime() - months * 30.44 * 86_400_000) : null;
}
