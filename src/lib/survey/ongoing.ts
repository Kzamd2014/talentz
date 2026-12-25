/**
 * Rules for an ongoing survey: one that stays open while people are added a
 * few at a time (new joiners, leavers). Pure; no database.
 *
 * With one or two people answering at a time, a figure that moves when they
 * do gives them away. So:
 * - Answers wait until the calendar quarter they were given in is over. They
 *   then join the results only as a batch of 5 or more
 *   (src/lib/data/results.ts). Until then no page says that any came in.
 * - Only the quarter of an answer is stored, never the day, and not even that
 *   once it is in the results.
 * - There are no live counts, groups, access codes, AI themes or reminders
 *   sent by hand.
 * - Nobody can be added twice, even after their address was deleted.
 * - It closes once, and can't be reopened to look for late answers.
 *
 * What is left: a batch still shows how many people it holds. Someone who
 * knows everyone invited can tell when all of them have answered, as with any
 * survey. And whoever adds people could add addresses of their own.
 */

/** A private link works for this long after it is first sent. The address is then deleted. */
export const ONGOING_LINK_DAYS = 30;
/** How long an ongoing survey runs unless a close date is chosen. */
export const ONGOING_DEFAULT_MONTHS = 12;
/** The longest it may run, counted from when it was made. */
export const ONGOING_MAX_MONTHS = 24;

const addMonths = (d: Date, months: number) => {
  const out = new Date(d);
  out.setUTCMonth(out.getUTCMonth() + months);
  return out;
};

/** The first day of a date's calendar quarter (UTC), as stored on an ongoing survey's responses. */
export const quarterOf = (d: Date) =>
  `${d.getUTCFullYear()}-${String(Math.floor(d.getUTCMonth() / 3) * 3 + 1).padStart(2, "0")}-01`;

/** Stored in place of the quarter once a response is in the results: the same for every one. */
export const RELEASED_ON = "2000-01-01";

/** Links first sent at or before this moment have run out. */
export const linkCutoff = (now: Date) => new Date(now.getTime() - ONGOING_LINK_DAYS * 86_400_000);

export const linkExpired = (sentAt: Date, now: Date) => sentAt <= linkCutoff(now);

/** When a person can last answer: when their link runs out, or the survey closes if that is sooner. */
export const answerBy = (sentAt: Date, closeAt: Date | null) => {
  const runsOut = new Date(sentAt.getTime() + ONGOING_LINK_DAYS * 86_400_000);
  return closeAt && closeAt < runsOut ? closeAt : runsOut;
};

export const defaultCloseAt = (now: Date) => addMonths(now, ONGOING_DEFAULT_MONTHS);

/** The latest close date allowed. A draft opened late already has a later one, which it may keep. */
export const latestCloseAt = (createdAt: Date, current: Date | null) => {
  const limit = addMonths(createdAt, ONGOING_MAX_MONTHS);
  return current && current > limit ? current : limit;
};
