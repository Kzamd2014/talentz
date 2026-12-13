/**
 * Check-in rhythm and dates for development plans. Plain date math on
 * yyyy-mm-dd strings in UTC, so it is the same on every server.
 */

export const RHYTHMS = ["none", "monthly", "quarterly", "review_date"] as const;
export type Rhythm = (typeof RHYTHMS)[number];

export const RHYTHM_LABELS: Record<Rhythm, string> = {
  none: "No reminders",
  monthly: "Every month",
  quarterly: "Every three months",
  review_date: "On the review date",
};

/** How many days before a check-in the reminder emails go out. */
export const REMINDER_DAYS_BEFORE = 7;

export function isRhythm(value: unknown): value is Rhythm {
  return typeof value === "string" && (RHYTHMS as readonly string[]).includes(value);
}

/** Today's date (UTC) as yyyy-mm-dd. */
export function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** A yyyy-mm-dd date plus whole days. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return isoDay(d);
}

/** A yyyy-mm-dd date plus whole months, kept to the last day of a shorter month (Jan 31 + 1 = Feb 28). */
export function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return isoDay(first);
}

/**
 * The next check-in date. `since` is the latest check-in, or the day the
 * rhythm was set when there is none yet. On the review date, the review is
 * the check-in: once a check-in is held on or after it, there is no next one
 * until the review date moves.
 */
export function nextCheckIn(opts: { rhythm: Rhythm; since: string; reviewOn: string | null; lastHeldOn: string | null }): string | null {
  const { rhythm, since, reviewOn, lastHeldOn } = opts;
  if (rhythm === "monthly") return addMonths(since, 1);
  if (rhythm === "quarterly") return addMonths(since, 3);
  if (rhythm === "review_date") {
    if (!reviewOn) return null;
    if (lastHeldOn && lastHeldOn >= reviewOn) return null;
    return reviewOn;
  }
  return null;
}

/** An action is overdue when its due date has passed and it isn't done. */
export function isOverdue(action: { dueOn: string | null; status: string }, today: string): boolean {
  return action.status !== "done" && action.dueOn !== null && action.dueOn < today;
}
