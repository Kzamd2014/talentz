/**
 * Change load: which groups are going through several changes at once, and
 * where go-live dates bunch up. Plain date math on yyyy-mm-dd strings, so the
 * same dates always give the same picture. It counts changes, not effort, and
 * uses no survey answers.
 */
import { addDays, addMonths } from "@/lib/dev-plans/check-ins";

/** People are still getting used to a change for a while after it goes live. */
export const SETTLING_DAYS = 30;
/** Go-lives this many days apart or closer count as bunched up. */
export const BUNCH_DAYS = 30;
export const LOAD_MONTHS = 12;

export type LoadChange = { id: string; name: string; startDate: string; goLiveDate: string | null; groups: string[] };
type ChangeRef = { id: string; name: string };
type GoLive = ChangeRef & { on: string };

/** `to` is null when the overlap runs past the months shown. */
export type Overlap = { changes: ChangeRef[]; from: string; to: string | null };
export type GroupLoad = {
  name: string;
  months: { month: string; count: number; goLives: string[] }[];
  /** The time with the most changes at once, or null when changes never overlap. */
  busiest: Overlap | null;
};
export type Bunch = { goLives: GoLive[]; days: number; sharedGroups: string[] };
export type LoadView = {
  months: string[];
  /** Busiest group first. */
  groups: GroupLoad[];
  bunches: Bunch[];
  /** Running or upcoming changes with nobody named as affected. */
  withoutGroups: ChangeRef[];
  withoutGoLive: ChangeRef[];
  /** Running or upcoming changes. */
  changes: number;
};

const ref = ({ id, name }: ChangeRef): ChangeRef => ({ id, name });
export const groupKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** The last day a change counts, or null while it has no go-live date. */
const lastDay = (c: LoadChange) => (c.goLiveDate ? addDays(c.goLiveDate, SETTLING_DAYS) : null);
const runsOn = (c: LoadChange, day: string) => {
  const last = lastDay(c);
  return c.startDate <= day && (last === null || day <= last);
};

/** The first peak: the most changes on any one day, and how long exactly those changes run together. */
function busiestTime(changes: LoadChange[], today: string, end: string): Overlap | null {
  // The count can only go up on a day a change starts, so those days (and today) are enough.
  const days = [today, ...changes.map((c) => c.startDate).filter((d) => d > today && d <= end)].sort();
  let best: { day: string; running: LoadChange[] } | null = null;
  for (const day of days) {
    const running = changes.filter((c) => runsOn(c, day));
    if (running.length >= 2 && running.length > (best?.running.length ?? 0)) best = { day, running };
  }
  if (!best) return null;
  const ends = best.running.map(lastDay).filter((d) => d !== null).sort();
  return { changes: best.running.map(ref), from: best.day, to: ends.length && ends[0] <= end ? ends[0] : null };
}

/** Every widest run of two or more go-lives within BUNCH_DAYS of each other. */
function findBunches(changes: LoadChange[], today: string): Bunch[] {
  const dated = changes
    .flatMap((c) => (c.goLiveDate && c.goLiveDate >= today ? [{ ...c, on: c.goLiveDate }] : []))
    .sort((a, b) => a.on.localeCompare(b.on) || a.name.localeCompare(b.name));
  const bunches: Bunch[] = [];
  let coveredTo = -1;
  for (let i = 0; i < dated.length; i++) {
    const limit = addDays(dated[i].on, BUNCH_DAYS);
    let j = i;
    while (j + 1 < dated.length && dated[j + 1].on <= limit) j++;
    if (j === i || j <= coveredTo) continue;
    coveredTo = j;
    const together = dated.slice(i, j + 1);
    const seen = new Map<string, { name: string; count: number }>();
    for (const c of together)
      for (const name of c.groups) {
        const entry = seen.get(groupKey(name)) ?? { name, count: 0 };
        entry.count++;
        seen.set(groupKey(name), entry);
      }
    bunches.push({
      goLives: together.map((c) => ({ ...ref(c), on: c.on })),
      days: Math.round((Date.parse(together.at(-1)!.on) - Date.parse(together[0].on)) / 86_400_000),
      sharedGroups: [...seen.values()].filter((g) => g.count >= 2).map((g) => g.name).sort((a, b) => a.localeCompare(b)),
    });
  }
  return bunches;
}

/** The load from today on. Each change's `groups` must not name a group twice. */
export function loadView(all: LoadChange[], today: string): LoadView {
  const firstMonth = `${today.slice(0, 7)}-01`;
  const months = Array.from({ length: LOAD_MONTHS }, (_, n) => addMonths(firstMonth, n));
  const end = addDays(addMonths(firstMonth, LOAD_MONTHS), -1);
  const changes = all
    .filter((c) => (lastDay(c) ?? today) >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name));

  const byGroup = new Map<string, { name: string; changes: LoadChange[] }>();
  for (const c of changes)
    for (const name of c.groups) {
      const entry = byGroup.get(groupKey(name)) ?? { name, changes: [] };
      entry.changes.push(c);
      byGroup.set(groupKey(name), entry);
    }

  const groups = [...byGroup.values()].map(({ name, changes: mine }): GroupLoad => ({
    name,
    months: months.map((month, n) => {
      const from = n === 0 ? today : month;
      const to = n + 1 < months.length ? addDays(months[n + 1], -1) : end;
      const days = [from, ...mine.map((c) => c.startDate).filter((d) => d > from && d <= to)];
      return {
        month,
        count: Math.max(...days.map((d) => mine.filter((c) => runsOn(c, d)).length)),
        goLives: mine.filter((c) => c.goLiveDate && c.goLiveDate >= from && c.goLiveDate <= to).map((c) => c.name),
      };
    }),
    busiest: busiestTime(mine, today, end),
  }));
  const peak = (g: GroupLoad) => Math.max(...g.months.map((m) => m.count));
  groups.sort((a, b) => peak(b) - peak(a) || a.name.localeCompare(b.name));

  return {
    months,
    groups,
    bunches: findBunches(changes, today),
    withoutGroups: changes.filter((c) => c.groups.length === 0).map(ref),
    withoutGoLive: changes.filter((c) => !c.goLiveDate).map(ref),
    changes: changes.length,
  };
}
