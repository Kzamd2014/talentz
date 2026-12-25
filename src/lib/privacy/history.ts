/**
 * Whether new figures are safe beside everything already shown. Pure; no
 * database.
 *
 * Checking each count against its own last value isn't enough: a group or a
 * statement that shows for the first time has no last value, yet it can still
 * be set against earlier figures. So a survey keeps a history of what it has
 * shown, as counts only, and new figures are checked against all of it.
 *
 * The rule: whatever someone adds up or subtracts, from any figures shown at
 * any time, two results are either about exactly the same people or differ by
 * at least the floor. It runs on responses, and again on the ratings of each
 * statement.
 *
 * How it is checked: people are sorted by the reading they first counted in
 * and their group. Every figure is a sum of those cells. Draw a line per cell,
 * from its reading to the figure that covers its group (or to "not shown"), as
 * thick as its number of people. Then the smallest difference anyone can work
 * out is the smallest cut that splits the drawing, so every cut must be none
 * or at least the floor.
 *
 * What is left: figures that differ by the floor or more can still hint at the
 * range of a smaller group's ratings, as two breakdowns of the same people do.
 */
import { passesFloor, ratedPerStatement, safeShift } from "./floor";

/** What one reading showed of one count: people added since the reading before, by group, and the groups shown. */
export type Cells = {
  added: [group: string | null, people: number][];
  shown: string[];
  /** The total itself wasn't shown (a statement under the floor). */
  hidden?: true;
};
/** One reading: responses, and the ratings of each statement whose cells differ from those of the responses. */
export type Reading = {
  responses: Cells;
  items: Record<string, Cells>;
  /** Manager team figures worked out beside this reading. Kept with the team figures and joined on when read. */
  pieces?: Pieces;
  /** Earlier readings may be missing, so nothing may show for the first time after this one. */
  incomplete?: true;
};
/** Sets of survey groups whose combined figures were shown: for responses, and for each statement. */
export type Pieces = { responses: string[][]; items: Record<string, string[][]> };
type Drawn = Cells & { pieces?: string[][] };

type Answered = { groupTag: string | null; answers: Parameters<typeof ratedPerStatement>[0][number]["answers"] };

/** The groups shown now, each with the statements left out of its figures. */
export type ShownGroups = Map<string, Set<string>>;

const cellsOf = (reading: Reading, itemId: string | null) => (itemId === null ? reading.responses : (reading.items[itemId] ?? reading.responses));

/** One count's readings, with the team pieces shown beside each. */
const drawn = (history: Reading[], itemId: string | null): Drawn[] =>
  history.map((r) => ({ ...cellsOf(r, itemId), pieces: (itemId === null ? r.pieces?.responses : r.pieces?.items[itemId]) ?? [] }));

/** The groups a reading showed: at all (null), or on one statement. */
export const shownIn = (reading: Reading, itemId: string | null): string[] => cellsOf(reading, itemId).shown;

/** People per group so far, over all readings. */
function countedSoFar(history: Reading[], itemId: string | null): Map<string | null, number> {
  const out = new Map<string | null, number>();
  for (const r of history) for (const [g, n] of cellsOf(r, itemId).added) out.set(g, (out.get(g) ?? 0) + n);
  return out;
}

function cells(history: Reading[], itemId: string | null, now: Map<string | null, number>, shown: string[]): Cells {
  const before = countedSoFar(history, itemId);
  const added = [...new Set([...before.keys(), ...now.keys()])]
    .map((g): [string | null, number] => [g, (now.get(g) ?? 0) - (before.get(g) ?? 0)])
    .filter(([, n]) => n !== 0)
    .sort(([a], [b]) => (a ?? "").localeCompare(b ?? "") || (a === null ? -1 : 1));
  const total = [...now.values()].reduce((a, b) => a + b, 0);
  return { added, shown: [...shown].sort((a, b) => a.localeCompare(b)), ...(passesFloor(total) ? {} : { hidden: true as const }) };
}

/** Counts per group: responses (null), and ratings per statement. */
function countsPerGroup(responses: Answered[], itemIds: string[]): Map<string | null, Map<string | null, number>> {
  const byGroup = new Map<string | null, Answered[]>();
  for (const r of responses) {
    const list = byGroup.get(r.groupTag);
    if (list) list.push(r);
    else byGroup.set(r.groupTag, [r]);
  }
  const out = new Map<string | null, Map<string | null, number>>([[null, new Map()], ...itemIds.map((id) => [id, new Map()] as const)]);
  for (const [g, set] of byGroup) {
    out.get(null)!.set(g, set.length);
    const rated = ratedPerStatement(set);
    for (const id of itemIds) if (rated.get(id)) out.get(id)!.set(g, rated.get(id)!);
  }
  return out;
}

/** The reading these figures would add to the history. */
export function readingOf(history: Reading[], responses: Answered[], itemIds: string[], shown: ShownGroups): Reading {
  const counts = countsPerGroup(responses, itemIds);
  const all = cells(history, null, counts.get(null)!, [...shown.keys()]);
  const same = JSON.stringify(all);
  const items: Record<string, Cells> = {};
  for (const id of itemIds) {
    const own = cells(history, id, counts.get(id)!, [...shown].filter(([, out]) => !out.has(id)).map(([g]) => g));
    if (JSON.stringify(own) !== same) items[id] = own;
  }
  return { responses: all, items };
}

/**
 * Whether one count's readings are safe together. A reading's `pieces` are
 * sets of groups whose combined figures showed beside it (manager teams). A
 * piece may later be joined with other groups, but once groups have shown only
 * together, showing them apart is never safe here: the drawing can't hold two
 * figures that overlap without one containing the other.
 */
export function safeTogether(readings: Drawn[]): boolean {
  const pieceWith = (r: Drawn, group: string) => (r.pieces ?? []).findIndex((tags) => tags.includes(group));
  for (const [i, r] of readings.entries()) {
    for (const tags of r.pieces ?? []) {
      if (tags.length < 2) continue;
      for (const later of readings.slice(i + 1)) {
        if (later.shown.some((g) => tags.includes(g))) return false;
        if ((later.pieces ?? []).some((p) => tags.some((t) => p.includes(t)) && !tags.every((t) => p.includes(t)))) return false;
      }
    }
  }
  const lines = new Map<string, Map<string, number>>();
  const draw = (a: string, b: string, people: number) => {
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!lines.has(from)) lines.set(from, new Map());
      lines.get(from)!.set(to, (lines.get(from)!.get(to) ?? 0) + people);
    }
  };
  let waiting: Cells["added"] = [];
  for (const [i, reading] of readings.entries()) {
    waiting = [...waiting, ...reading.added];
    // A total that wasn't shown gives no reading of its own: its people first count in the next one.
    if (reading.hidden) continue;
    for (const [group, people] of waiting) {
      if (people < 0) return false;
      if (people === 0) continue;
      const next = group === null ? -1 : readings.findIndex((r, j) => j >= i && !r.hidden && (r.shown.includes(group) || pieceWith(r, group) >= 0));
      const covers = next < 0 ? "not shown" : readings[next].shown.includes(group!) ? `group:${next}:${group}` : `piece:${next}:${pieceWith(readings[next], group!)}`;
      draw(`reading:${i}`, covers, people);
    }
    waiting = [];
  }
  return everyCutSafe(lines);
}

/**
 * Whether every way to split a weighted graph cuts nothing or the floor or
 * more. Each pass visits nodes in order of how strongly they are tied to those
 * already visited. Two nodes tied by the floor or more can never be split by a
 * smaller cut, so they are merged; the last node visited is cut off by exactly
 * its ties, so if those are too few the answer is no. (Nagamochi and Ibaraki.)
 */
function everyCutSafe(lines: Map<string, Map<string, number>>): boolean {
  while (lines.size) {
    const merge: [string, string][] = [];
    const left = new Set(lines.keys());
    const tied = new Map<string, number>();
    const [start] = left;
    let node: string | undefined = start;
    let last = start;
    while (node !== undefined) {
      left.delete(node);
      last = node;
      for (const [to, people] of lines.get(node)!) {
        if (!left.has(to)) continue;
        const now = (tied.get(to) ?? 0) + people;
        tied.set(to, now);
        if (passesFloor(now)) merge.push([node, to]);
      }
      tied.delete(node);
      node = undefined;
      for (const [to, n] of tied) if (node === undefined || n > tied.get(node)!) node = to;
    }
    // Everything tied to the start was one piece, now merged to a single node: done with it.
    if (last === start) {
      lines.delete(start);
      continue;
    }
    if (!safeShift([...lines.get(last)!.values()].reduce((a, b) => a + b, 0))) return false;
    const into = new Map<string, string>();
    const find = (n: string): string => (into.has(n) ? find(into.get(n)!) : n);
    for (const [a, b] of merge) {
      const [keep, gone] = [find(a), find(b)];
      if (keep === gone) continue;
      into.set(gone, keep);
      for (const [to, people] of lines.get(gone)!) {
        lines.get(to)!.delete(gone);
        if (to === keep) continue;
        lines.get(keep)!.set(to, (lines.get(keep)!.get(to) ?? 0) + people);
        lines.get(to)!.set(keep, (lines.get(to)!.get(keep) ?? 0) + people);
      }
      lines.delete(gone);
    }
  }
  return true;
}

/** Whether a reading is safe beside every earlier one, on responses and on each statement. */
export function safeBeside(history: Reading[], next: Reading, itemIds: string[]): boolean {
  const all = [...history, next];
  return [null, ...itemIds].every((id) => safeTogether(drawn(all, id)));
}

/** Whether combined figures for sets of groups may show beside the last reading, for responses (null) or one statement. */
export function piecesSafe(history: Reading[], itemId: string | null, pieces: string[][]): boolean {
  if (pieces.length && history.some((r) => r.incomplete)) return false;
  const readings = drawn(history, itemId);
  return safeTogether([...readings.slice(0, -1), { ...readings.at(-1)!, pieces }]);
}

/** Leave out as few of `candidates` as it takes to be safe, smallest first. */
export function keepSafe(candidates: string[], size: (key: string) => number, safe: (kept: string[]) => boolean): string[] {
  let kept = [...candidates].sort((a, b) => size(a) - size(b) || a.localeCompare(b));
  const dropped: string[] = [];
  while (kept.length && !safe(kept)) dropped.push(kept.shift()!);
  // One may have been dropped only because it was smaller than the one at fault.
  for (const key of dropped.reverse()) if (safe([...kept, key])) kept = [...kept, key];
  return kept;
}

/**
 * What of the shown groups to hold back so nothing shown for the first time
 * can be set against earlier figures. Groups and statements the last reading
 * showed are never held back here: if those aren't safe, the caller keeps all
 * the earlier figures (safeBeside).
 */
export function holdBackNew(history: Reading[], responses: Answered[], itemIds: string[], shown: ShownGroups): ShownGroups {
  if (!history.length) return shown;
  if (history.some((r) => r.incomplete)) return onlyAsShown(history.at(-1)!, shown, itemIds);
  const counts = countsPerGroup(responses, itemIds);
  const settle = (itemId: string | null, groups: string[]): Set<string> => {
    const now = counts.get(itemId)!;
    const old = groups.filter((g) => cellsOf(history.at(-1)!, itemId).shown.includes(g));
    const before = drawn(history, itemId);
    const kept = keepSafe(
      groups.filter((g) => !old.includes(g)),
      (g) => now.get(g) ?? 0,
      (more) => safeTogether([...before, cells(history, itemId, now, [...old, ...more])]),
    );
    return new Set([...old, ...kept]);
  };
  const groups = settle(null, [...shown.keys()]);
  const out: ShownGroups = new Map([...groups].map((g) => [g, new Set(shown.get(g))]));
  for (const id of itemIds) {
    const keep = settle(id, [...out].filter(([, left]) => !left.has(id)).map(([g]) => g));
    for (const [g, left] of out) if (!keep.has(g)) left.add(id);
  }
  return out;
}

/** Only what the last reading showed: for working the same figures out again, or when earlier readings may be missing. */
export function onlyAsShown(last: Reading, shown: ShownGroups, itemIds: string[]): ShownGroups {
  return new Map(
    [...shown]
      .filter(([g]) => last.responses.shown.includes(g))
      .map(([g, left]) => [g, new Set([...left, ...itemIds.filter((id) => !cellsOf(last, id).shown.includes(g))])]),
  );
}
