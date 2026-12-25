/**
 * What the results page says about themes that move together. The words keep
 * to "tended to": never "drives", "impact" or "because".
 */
import { byWord, type LinkLevel, type ThemeLink } from "@/lib/scoring/links";
import type { CompetencyScore } from "@/lib/scoring/score";

export const LINK_WORDS: Record<LinkLevel, string> = {
  close: "Moves closely with it",
  some: "Moves with it to some extent",
  unclear: "No clear link",
  opposite: "Tends to move the other way",
};

export const LINKS_CAUTION =
  "Moving together doesn\u2019t show that one causes the other. Something else, such as a recent change at work, may affect both. Talk with the team before you decide what to do.";

export type LinkRow = { id: string; name: string; level: LinkLevel; mean: number | null; target: number | null; gap: number | null; /** Linked, and below target: worth talking about first. */ start: boolean };
export type LinksView = { outcome: { id: string; name: string }; choices: { id: string; name: string }[]; rows: LinkRow[] };

/** Compare with the section asked for, else the one named Engagement, else the first. Null when there is nothing to show. */
export function linksView(links: ThemeLink[], sections: CompetencyScore[], asked?: string): LinksView | null {
  const linked = new Set(links.flatMap((l) => [l.a, l.b]));
  const choices = sections.filter((s) => linked.has(s.competencyId)).map((s) => ({ id: s.competencyId, name: s.name }));
  const outcome = choices.find((c) => c.id === asked) ?? choices.find((c) => /^(employee |team |work )?engagement$/i.test(c.name.trim())) ?? choices[0];
  if (!outcome) return null;
  const byId = new Map(sections.map((s) => [s.competencyId, s]));
  // Within a word, the largest gap to target first. The figure behind the word is never used to order them.
  const gapOf = (l: ThemeLink) => byId.get(l.a === outcome.id ? l.b : l.a)?.gap ?? -Infinity;
  const rows = byWord(links.filter((l) => l.a === outcome.id || l.b === outcome.id).sort((x, y) => (gapOf(x) === gapOf(y) ? 0 : gapOf(y) - gapOf(x))))
    .flatMap((l): LinkRow[] => {
      const s = byId.get(l.a === outcome.id ? l.b : l.a);
      return s ? [{ id: s.competencyId, name: s.name, level: l.level, mean: s.mean, target: s.target, gap: s.gap, start: (l.level === "close" || l.level === "some") && s.gap !== null && s.gap > 0 }] : [];
    });
  return rows.length ? { outcome, choices, rows } : null;
}

const list = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** The section's one-sentence finding. */
export function linksSummary({ outcome, rows }: LinksView): string {
  const start = rows.filter((r) => r.start).slice(0, 3).map((r) => r.name);
  if (start.length) return `People who scored ${list(start)} higher also tended to score ${outcome.name} higher, and ${start.length === 1 ? "it is" : "they are"} below target. That makes ${start.length === 1 ? "it" : "them"} a good place to start the conversation.`;
  const linked = rows.filter((r) => r.level === "close" || r.level === "some").slice(0, 3).map((r) => r.name);
  if (linked.length) return `People who scored ${list(linked)} higher also tended to score ${outcome.name} higher.`;
  return `None of the others clearly moved up with ${outcome.name} in this survey.`;
}
