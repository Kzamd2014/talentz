/**
 * Search over the Help guides. It runs in the reader's browser, so what they
 * type is never sent anywhere. Pure functions.
 */
import { type Block, blockText } from "./markdown";

export type SearchEntry = {
  slug: string;
  title: string;
  summary: string;
  keywords: string;
  /** The guide's text, split at its headings. The first part comes before any heading. */
  parts: { id: string | null; heading: string; text: string }[];
};

/** What search needs to know about a guide. */
type Searchable = { slug: string; title: string; summary: string; keywords: string; blocks: Block[] };

/** Guides made ready for search: their text, split at the headings. */
export function toSearchEntries(guides: Searchable[]): SearchEntry[] {
  return guides.map((g) => {
    const parts: SearchEntry["parts"] = [{ id: null, heading: "", text: "" }];
    for (const b of g.blocks) {
      if (b.type === "heading") parts.push({ id: b.id, heading: b.text, text: "" });
      else parts[parts.length - 1].text += `${blockText(b)} `;
    }
    return { slug: g.slug, title: g.title, summary: g.summary, keywords: g.keywords, parts };
  });
}

export type SearchResult = {
  slug: string;
  title: string;
  summary: string;
  /** The part of the guide that matches best, when it isn't the guide as a whole. */
  part: { id: string; heading: string } | null;
};

/** "surveys" and "survey", "copies" and "copy" count as the same word. */
const stem = (w: string) => {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  return w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
};

/** Words that say nothing about the subject of a question. */
const FILLER = new Set(
  "a an and are be can did do does for from get go have how i in into is it its me my of on or our should so that the their them then there they this to up use we what when where which who why will with you your talentz".split(" ").map(stem),
);

export const words = (text: string) =>
  (text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? []).map(stem);

/** The words of a question that are worth looking for. */
export function searchTerms(query: string): string[] {
  const all = [...new Set(words(query))];
  const useful = all.filter((w) => !FILLER.has(w));
  return useful.length ? useful : all;
}

/** 1 for a whole word, less for the start of one, 0 for neither. */
const hit = (term: string, list: string[]) =>
  list.includes(term) ? 1 : term.length >= 2 && list.some((w) => w.startsWith(term)) ? 0.6 : 0;

type Scored = {
  entry: SearchEntry;
  order: number;
  /** For each term: how well the title, keywords and summary match, then each part. */
  terms: { title: number; top: number; parts: number[] }[];
};

/** How well each guide matches each word. */
export function scoreGuides(entries: SearchEntry[], terms: string[]): Scored[] {
  return entries.map((entry, order) => {
    const title = words(entry.title);
    const keywords = words(entry.keywords);
    const summary = words(entry.summary);
    const parts = entry.parts.map((p) => ({ h: words(p.heading), t: words(p.text) }));
    return {
      entry,
      order,
      terms: terms.map((term) => ({
        title: hit(term, title),
        top: 10 * hit(term, title) + 6 * hit(term, keywords) + 4 * hit(term, summary),
        parts: parts.map((p) => 5 * hit(term, p.h) + hit(term, p.t)),
      })),
    };
  });
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

export function searchGuides(entries: SearchEntry[], query: string, limit = 12): SearchResult[] {
  const terms = searchTerms(query);
  if (!terms.length) return [];
  const scored = scoreGuides(entries, terms).map(({ entry, order, terms: hits }) => {
    const whole = hits.map((t) => t.top + Math.max(...t.parts));
    const partScores = entry.parts.map((_, i) => sum(hits.map((t) => t.parts[i])));
    const bestPart = partScores.indexOf(Math.max(...partScores));
    const inTitle = sum(hits.map((t) => t.title));
    const part = inTitle < terms.length && partScores[bestPart] >= 1 ? entry.parts[bestPart] : null;
    return { e: entry, order, found: whole.filter((s) => s > 0).length, score: sum(whole), part };
  });
  // Guides with every word first; if none has them all, the ones with the most.
  const most = Math.max(...scored.map((s) => s.found));
  if (most === 0) return [];
  return scored
    .filter((s) => s.found === most)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map(({ e, part }) => ({
      slug: e.slug,
      title: e.title,
      summary: e.summary,
      part: part?.id ? { id: part.id, heading: part.heading } : null,
    }));
}
