/**
 * Change load: which groups are going through several changes at once, and
 * where go-live dates bunch up. Plain date math on yyyy-mm-dd strings, so the
 * same dates always give the same picture. It counts changes and, where the
 * practitioner recorded how big each one is for a group, adds up their sizes.
 * It uses no survey answers.
 */
import { addDays, addMonths } from "@/lib/dev-plans/check-ins";

/** People are still getting used to a change for a while after it goes live. */
export const SETTLING_DAYS = 30;
/** Go-lives this many days apart or closer count as bunched up. */
export const BUNCH_DAYS = 30;
export const LOAD_MONTHS = 12;

export type LoadChange = {
  id: string;
  name: string;
  startDate: string;
  goLiveDate: string | null;
  groups: string[];
  /** How big the change is for a group, 1 (small) to 3 (large), by groupKey. Left out when nobody recorded it. */
  sizes?: Record<string, number>;
};
type ChangeRef = { id: string; name: string };
/** `size` is null when nobody recorded how big the change is for the group. */
export type SizedRef = ChangeRef & { size: number | null };
/** Sizes added up over changes running on the same day. `partial` when some of them have no size, so the real total is higher. */
export type Load = { size: number; partial: boolean };
type GoLive = ChangeRef & { on: string };

/** `to` is null when the overlap runs past the months shown. */
export type Overlap = { changes: SizedRef[]; load: Load; from: string; to: string | null };
export type GroupLoad = {
  name: string;
  months: { month: string; count: number; load: Load; goLives: string[] }[];
  /** The time with the most changes at once, or null when changes never overlap. */
  busiest: Overlap | null;
};
export type Bunch = { goLives: GoLive[]; days: number; sharedGroups: string[] };
export type LoadView = {
  months: string[];
  /** Busiest group first: most changes at once, then the biggest total size. */
  groups: GroupLoad[];
  bunches: Bunch[];
  /** Running or upcoming changes with nobody named as affected. */
  withoutGroups: ChangeRef[];
  withoutGoLive: ChangeRef[];
  /** Running or upcoming changes with groups whose size nobody recorded. */
  withoutSize: (ChangeRef & { groups: string[] })[];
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

const sizeFor = (c: LoadChange, group: string) => c.sizes?.[groupKey(group)] ?? null;
const addUp = (running: LoadChange[], group: string): Load => ({
  size: running.reduce((sum, c) => sum + (sizeFor(c, group) ?? 0), 0),
  partial: running.some((c) => sizeFor(c, group) === null),
});
/** The heavier of two loads; with equal sizes, the one with changes still to size. */
const heavier = (a: Load, b: Load) => (b.size > a.size || (b.size === a.size && b.partial) ? b : a);

/** The first peak: the most changes on any one day, and how long exactly those changes run together. */
function busiestTime(group: string, changes: LoadChange[], today: string, end: string): Overlap | null {
  // The count can only go up on a day a change starts, so those days (and today) are enough.
  const days = [today, ...changes.map((c) => c.startDate).filter((d) => d > today && d <= end)].sort();
  let best: { day: string; running: LoadChange[] } | null = null;
  for (const day of days) {
    const running = changes.filter((c) => runsOn(c, day));
    if (running.length >= 2 && running.length > (best?.running.length ?? 0)) best = { day, running };
  }
  if (!best) return null;
  const ends = best.running.map(lastDay).filter((d) => d !== null).sort();
  return { changes: best.running.map((c) => ({ ...ref(c), size: sizeFor(c, group) })), load: addUp(best.running, group), from: best.day, to: ends.length && ends[0] <= end ? ends[0] : null };
}

/** Other changes that run at the same time as this one, from today on, for at least one of the same groups. Only groups in common are named. */
export function overlapping(id: string, all: LoadChange[], today: string): { id: string; name: string; groups: string[] }[] {
  const mine = all.find((c) => c.id === id);
  if (!mine) return [];
  const last = lastDay(mine);
  const groups = new Set(mine.groups.map(groupKey));
  return all.flatMap((c) => {
    const theirs = lastDay(c);
    const from = [mine.startDate, c.startDate, today].sort().at(-1)!;
    if (c.id === id || (last !== null && last < from) || (theirs !== null && theirs < from)) return [];
    const shared = c.groups.filter((g) => groups.has(groupKey(g)));
    return shared.length ? [{ ...ref(c), groups: shared }] : [];
  });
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

/** How strongly to mark a month: 2 for three or more changes or a total size of 6, 1 for two changes or a size of 3. */
export const loadLevel = ({ count, load }: { count: number; load: Load }) => (count >= 3 || load.size >= 6 ? 2 : count === 2 || load.size >= 3 ? 1 : 0);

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
      const running = days.map((d) => mine.filter((c) => runsOn(c, d)));
      return {
        month,
        count: Math.max(...running.map((r) => r.length)),
        load: running.map((r) => addUp(r, name)).reduce(heavier),
        goLives: mine.filter((c) => c.goLiveDate && c.goLiveDate >= from && c.goLiveDate <= to).map((c) => c.name),
      };
    }),
    busiest: busiestTime(name, mine, today, end),
  }));
  const peak = (g: GroupLoad) => Math.max(...g.months.map((m) => m.count));
  const heaviest = (g: GroupLoad) => Math.max(...g.months.map((m) => m.load.size));
  groups.sort((a, b) => peak(b) - peak(a) || heaviest(b) - heaviest(a) || a.name.localeCompare(b.name));

  return {
    months,
    groups,
    bunches: findBunches(changes, today),
    withoutGroups: changes.filter((c) => c.groups.length === 0).map(ref),
    withoutGoLive: changes.filter((c) => !c.goLiveDate).map(ref),
    withoutSize: changes.flatMap((c) => {
      const unsized = c.groups.filter((g) => sizeFor(c, g) === null);
      return unsized.length ? [{ ...ref(c), groups: unsized }] : [];
    }),
    changes: changes.length,
  };
}
