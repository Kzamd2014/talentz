/**
 * Which of a manager's teams may be shown, and which statements to leave out
 * of each. Pure; no database.
 *
 * A team is a set of survey groups (its group tags, matched without regard to
 * case). Someone with the organization's results may already know the
 * organization total and each org-level group the results show (worked out
 * here exactly as getResults does). So responses are split into pieces:
 *
 * - each org-level shown group is a piece of its own, already known;
 * - the other responses whose group belongs to exactly the same set of this
 *   manager's teams form one piece;
 * - everything else is the rest.
 *
 * A new piece is shown only with at least ANONYMITY_FLOOR responses, and what
 * is left over once known and shown pieces are taken from the total must be
 * none or at least the floor; if not, the smallest new pieces are withheld
 * until it is. A team is shown only when every piece of it is shown. So
 * anything a manager can work out by adding or subtracting their teams, the
 * organization total and org-level groups is a sum of pieces of at least the
 * floor, or the rest, which is too. The same is done per statement, counting
 * ratings instead of responses.
 */
import { ANONYMITY_FLOOR, groupsToShow, isRating, type ScoringAnswer, type ScoringResponse, statementsToWithhold } from "./score";

export type TeamSpec = { id: string; tags: string[] };
export type TeamVisibility = { shown: Set<string>; withheld: Map<string, Set<string>>; members: Map<string, ScoringResponse[]> };

const norm = (tag: string) => tag.trim().toLowerCase();

/**
 * New pieces to show, given the total and the pieces already known: each at
 * least the floor, and the left-over none or at least the floor (smallest
 * withheld first).
 */
export function piecesToShow(total: number, known: number, pieces: Map<string, number>): Set<string> {
  const shown = [...pieces].filter(([, n]) => n >= ANONYMITY_FLOOR).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
  let leftOver = total - known - shown.reduce((n, [, size]) => n + size, 0);
  while (leftOver > 0 && leftOver < ANONYMITY_FLOOR && shown.length > 0) leftOver += shown.shift()![1];
  return new Set(shown.map(([k]) => k));
}

export function teamsToShow(responses: ScoringResponse[], teams: TeamSpec[], ratingIds: string[]): TeamVisibility {
  const isRated = (a: ScoringAnswer) => !a.dontKnow && isRating(a.rating);
  const ratedIn = (set: ScoringResponse[]) => {
    const counts = new Map<string, number>();
    for (const r of set) for (const a of r.answers) if (isRated(a)) counts.set(a.itemId, (counts.get(a.itemId) ?? 0) + 1);
    return counts;
  };

  // The organization's own group rules, as in getResults.
  const groupSizes = new Map<string | null, number>();
  for (const r of responses) groupSizes.set(r.groupTag, (groupSizes.get(r.groupTag) ?? 0) + 1);
  const orgShown = groupsToShow(groupSizes);
  const orgWithheld = statementsToWithhold(
    ratingIds,
    ratedIn(responses),
    new Map([...orgShown].map((g) => [g, ratedIn(responses.filter((r) => r.groupTag === g))])),
  );

  const tagSets = teams.map((t) => ({ id: t.id, tags: new Set(t.tags.map(norm)) }));
  const teamsOf = (tag: string | null) => (tag === null ? [] : tagSets.filter((t) => t.tags.has(norm(tag))).map((t) => t.id).sort());

  // Pieces of the manager's teams, and which org-level groups each team holds.
  const pieces = new Map<string, ScoringResponse[]>();
  const teamPieces = new Map<string, Set<string>>(tagSets.map((t) => [t.id, new Set()]));
  const teamGroups = new Map<string, Set<string>>(tagSets.map((t) => [t.id, new Set()]));
  const members = new Map<string, ScoringResponse[]>(tagSets.map((t) => [t.id, []]));
  for (const r of responses) {
    const ids = teamsOf(r.groupTag);
    for (const id of ids) members.get(id)!.push(r);
    if (!ids.length) continue;
    if (orgShown.has(r.groupTag!)) {
      for (const id of ids) teamGroups.get(id)!.add(r.groupTag!);
      continue;
    }
    const key = ids.join(",");
    pieces.set(key, [...(pieces.get(key) ?? []), r]);
    for (const id of ids) teamPieces.get(id)!.add(key);
  }

  const knownSize = [...orgShown].reduce((n, g) => n + (groupSizes.get(g) ?? 0), 0);
  const shownPieces = piecesToShow(responses.length, knownSize, new Map([...pieces].map(([k, set]) => [k, set.length])));

  // Per statement: the same, with org-level groups counted only where the organization shows that statement.
  const totalRated = ratedIn(responses);
  const groupRated = new Map([...orgShown].map((g) => [g, ratedIn(responses.filter((r) => r.groupTag === g))]));
  const pieceRated = new Map([...shownPieces].map((k) => [k, ratedIn(pieces.get(k)!)]));
  const pieceWithheld = new Map([...shownPieces].map((k) => [k, new Set<string>()]));
  for (const itemId of ratingIds) {
    const known = [...orgShown].filter((g) => !orgWithheld.get(g)!.has(itemId)).reduce((n, g) => n + (groupRated.get(g)!.get(itemId) ?? 0), 0);
    const keep = piecesToShow(totalRated.get(itemId) ?? 0, known, new Map([...pieceRated].map(([k, rated]) => [k, rated.get(itemId) ?? 0])));
    for (const k of shownPieces) if (!keep.has(k)) pieceWithheld.get(k)!.add(itemId);
  }

  const shown = new Set<string>();
  const withheld = new Map<string, Set<string>>();
  for (const t of tagSets) {
    const own = [...teamPieces.get(t.id)!];
    const groups = [...teamGroups.get(t.id)!];
    if (!own.length && !groups.length) continue;
    if (!own.every((k) => shownPieces.has(k))) continue;
    shown.add(t.id);
    withheld.set(t.id, new Set([...own.flatMap((k) => [...pieceWithheld.get(k)!]), ...groups.flatMap((g) => [...orgWithheld.get(g)!])]));
  }
  return { shown, withheld, members };
}
