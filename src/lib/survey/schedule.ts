/** A survey that repeats by itself: how often, when next, and for how long. Pure; no database. */
import { addDays, addMonths, isoDay } from "@/lib/dev-plans/check-ins";

export const REPEAT_MONTHS = [1, 3, 6] as const;
export const REPEAT_TEXT: Record<number, string> = { 1: "Every month", 3: "Every 3 months", 6: "Every 6 months" };
export const OPEN_DAYS = [7, 14, 21] as const;
export const OPEN_DAYS_TEXT: Record<number, string> = { 7: "1 week", 14: "2 weeks", 21: "3 weeks" };
/** Practitioners get an email this many days before a round opens, to check who is on the list. */
export const NOTICE_DAYS = 7;
/** For this many days after a round opens, links that couldn't be sent are tried again. */
export const RETRY_DAYS = 2;

export type ScheduleInput = { everyMonths: number; opensOn: string; openDays: number; samePeople: boolean };
export type ScheduleErrors = Partial<Record<"everyMonths" | "opensOn" | "openDays" | "samePeople", string>>;

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && isoDay(new Date(`${s}T00:00:00Z`)) === s;

/** Check what came from the form. */
export function validateSchedule(raw: Record<string, unknown>, today = isoDay(new Date())): { ok: true; schedule: ScheduleInput } | { ok: false; errors: ScheduleErrors } {
  const errors: ScheduleErrors = {};
  const everyMonths = Number(raw.everyMonths);
  const openDays = Number(raw.openDays);
  const opensOn = typeof raw.opensOn === "string" ? raw.opensOn : "";
  if (!(REPEAT_MONTHS as readonly number[]).includes(everyMonths)) errors.everyMonths = "Choose how often to repeat it.";
  if (!(OPEN_DAYS as readonly number[]).includes(openDays)) errors.openDays = "Choose how long it stays open.";
  if (!isDay(opensOn)) errors.opensOn = "Choose the day it opens.";
  else if (opensOn <= today) errors.opensOn = "Choose a day after today.";
  else if (opensOn > addMonths(today, 12)) errors.opensOn = "Choose a day within the next 12 months.";
  if (raw.samePeople !== "yes" && raw.samePeople !== "no") errors.samePeople = "Choose who to ask.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, schedule: { everyMonths, opensOn, openDays, samePeople: raw.samePeople === "yes" } };
}

/** The next opening day, counted from the first, that comes after `after` (the day the round before it closes). */
export function nextOpening(first: string, everyMonths: number, after: string): string {
  for (let n = 1; ; n++) {
    const day = addMonths(first, everyMonths * n);
    if (day > after) return day;
  }
}

/** Closes at the end of the last day (UTC). Opened today for 7 days, it closes at the end of the same weekday next week. */
export const closesAt = (openedOn: string, openDays: number) => new Date(`${addDays(openedOn, openDays)}T23:59:59Z`);

/** "March 1, 2027". */
export const longDay = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" });
