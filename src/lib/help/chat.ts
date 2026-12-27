/**
 * The help chat's built-in answers: the part of a Help guide that fits a
 * question best. Runs in the reader's browser, so without AI what they type is
 * never sent anywhere. Pure functions. The AI side is src/lib/ai/help-chat.ts.
 */
import type { Guide } from "./guides";
import type { Block } from "./markdown";
import { scoreGuides, searchTerms, toSearchEntries, words } from "./search";

export type ChatGuide = Pick<Guide, "slug" | "title" | "summary" | "keywords" | "open" | "blocks">;

export const chatGuide = ({ slug, title, summary, keywords, open, blocks }: Guide): ChatGuide => ({ slug, title, summary, keywords, open, blocks });

export const CHAT_LIMIT = 300;

export type GuideLink = { slug: string; title: string };

export type ChatAnswer =
  /** Part of a guide, word for word. */
  | { kind: "guide"; guide: GuideLink; part: { id: string; heading: string } | null; blocks: Block[]; open: ChatGuide["open"]; more: GuideLink[] }
  /** Written by the organization's AI from the guides. */
  | { kind: "ai"; blocks: Block[]; more: GuideLink[] }
  | { kind: "hello" }
  | { kind: "thanks" }
  /** Asks for figures, which the guides don't have. */
  | { kind: "results" }
  | { kind: "none" };

/** Words people say to a chat that don't say what they are after. */
const CHATTY = new Set(
  words(
    "a able about after ah also am any anyone but cant could didnt doesnt dont exactly explain happen happens hello help hey hi if im is isnt ive just know like make maybe need not ok okay please possible quick really show some somebody someone something tell thank thanks trying two understand want wanted way whats wheres would yes",
  ),
);

/** Words the guides don't use, and what they call it. */
const SAME = new Map([
  ["reminder", "remind"],
  ["employee", "people"],
  ["staff", "people"],
  ["upload", "import"],
  ["boss", "manager"],
  ["score", "result"],
  ["erase", "delete"],
  ["remove", "delete"],
]);

/** The words of a chat message that are worth looking for. */
export function chatTerms(question: string): string[] {
  // "Why can't I see any scores?" is about what is hidden.
  const plain = question.replace(/\b(can['’]?t|cannot|don['’]?t)( \w+)? see\b/gi, "hidden");
  const kept = words(plain).filter((w) => !CHATTY.has(w));
  const terms = searchTerms(kept.map((w) => SAME.get(w) ?? w).join(" "));
  // searchTerms gives filler back when there is nothing else.
  return terms.every((t) => searchTerms(`${t} zz`).length === 1) ? [] : terms;
}

/** "What are our lowest scores?", but not "How do we read our scores?". */
const asksForFigures = (q: string) =>
  /^(what|which|who|how)\b/i.test(q.trim()) && !/\bhow (do|can|to|should)\b|\bmean/i.test(q) && /\b(our|lowest|highest|least|worst|best)\b/i.test(q) && /\b(scores?|results?|groups?|teams?|gaps?|areas?|themes?|ready|adoption|engagement)\b/i.test(q);
const THIS_PAGE = /\b(this|here)\b/i;
const link = (g: ChatGuide): GuideLink => ({ slug: g.slug, title: g.title });

/** The text under one heading or, for a whole guide, its opening and first part. */
function excerpt(guide: ChatGuide, part: string | null): Block[] {
  const headings = guide.blocks.flatMap((b, i) => (b.type === "heading" ? [i] : []));
  const at = part ? guide.blocks.findIndex((b) => b.type === "heading" && b.id === part) : -1;
  if (at >= 0) return guide.blocks.slice(at + 1, headings.find((i) => i > at));
  return guide.blocks.slice(0, headings[1]);
}

const show = (guide: ChatGuide, part: { id: string; heading: string } | null, more: ChatGuide[]): ChatAnswer => ({
  kind: "guide",
  guide: link(guide),
  part,
  blocks: excerpt(guide, part?.id ?? null),
  open: guide.open,
  more: more.map(link),
});

type Match = { guide: ChatGuide; part: { id: string; heading: string } | null; score: number };

/**
 * The guides that fit these words best. Unlike the search box, a guide needn't
 * have every word: people chat in whole sentences, so a word few guides use
 * ("owner") counts for more than one they all use ("make").
 */
export function matchForChat(guides: ChatGuide[], terms: string[], limit: number): { covered: number; matches: Match[] } {
  if (!terms.length) return { covered: 0, matches: [] };
  const scored = scoreGuides(toSearchEntries(guides), terms);
  const has = (t: { top: number; parts: number[] }) => t.top > 0 || t.parts.some((p) => p > 0);
  const weight = terms.map((_, i) => Math.log(1 + guides.length / (1 + scored.filter((s) => has(s.terms[i])).length)));
  const total = weight.reduce((a, b) => a + b, 0);
  const matches = scored
    .map(({ entry, order, terms: hits }) => {
      let score = 0;
      let covered = 0;
      const parts = entry.parts.map(() => 0);
      hits.forEach((t, i) => {
        // A heading that repeats the title says nothing new.
        score += weight[i] * (t.top + Math.min(Math.max(...t.parts), t.title ? 1 : Infinity));
        if (has(t)) covered += weight[i];
        // Having a word at all matters most, then having it in the heading.
        t.parts.forEach((p, n) => (parts[n] += p > 0 ? weight[i] * (5 + p) : 0));
      });
      if (hits.every((t) => t.title > 0)) score *= 1.5;
      const best = entry.parts[parts.indexOf(Math.max(...parts))];
      const part = best.id && Math.max(...parts) > 0 ? { id: best.id, heading: best.heading } : null;
      return { guide: guides[order], part, score: score * (covered / total), covered: covered / total };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return { covered: matches[0]?.covered ?? 0, matches };
}

/** Answer from the guides alone. `page` is the guide for the page the reader is on. */
export function chatAnswer(guides: ChatGuide[], question: string, page: string | null): ChatAnswer {
  const here = guides.find((g) => g.slug === page);
  const terms = chatTerms(question);
  // "What can I do on this page?"
  const beyondPage = terms.filter((t) => !["page", "screen"].includes(t));
  if (here && THIS_PAGE.test(question) && !beyondPage.length) return show(here, null, []);
  if (!terms.length) {
    if (/\b(thanks|thank you|thx|cheers)\b/i.test(question)) return { kind: "thanks" };
    if (/\b(hi|hello|hey|help)\b/i.test(question)) return { kind: "hello" };
    return { kind: "none" };
  }
  if (asksForFigures(question)) return { kind: "results" };
  const { covered, matches } = matchForChat(guides, terms, 4);
  // With less than half of what was asked, the guide is probably about something else.
  if (covered < 0.5) return { kind: "none" };
  const [best, ...rest] = matches;
  return show(best.guide, best.part, rest.filter((m) => m.score > best.score / 4).map((m) => m.guide));
}

/** Questions to start with. The first is about the page, when it has a guide. */
export const starters = (page: string | null, forPractitioners: boolean): string[] => [
  ...(page ? ["What can I do on this page?"] : []),
  ...(forPractitioners ? ["How do I invite people?", "Why are my results hidden?"] : ["Who can see my answers?", "What can managers see?"]),
];
