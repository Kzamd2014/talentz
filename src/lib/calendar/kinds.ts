/** Dates a signed-in person can add to their calendar. */
export const CALENDAR_KINDS = ["survey", "check-in", "review", "go-live", "training", "comms"] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];

export function isCalendarKind(value: string): value is CalendarKind {
  return (CALENDAR_KINDS as readonly string[]).includes(value);
}
