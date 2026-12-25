/**
 * Search over the Help guides. It runs in the reader's browser, so what they
 * type is never sent anywhere. Pure functions.
 */
export type SearchEntry = {
  slug: string;
  title: string;
  summary: string;
  keywords: string;
  /** The guide's text, split at its headings. The first part comes before any heading. */
  parts: { id: string | null; heading: string; text: string }[];
};

export type SearchResult = {
  slug: string;
  title: string;
  summary: string;
  /** The part of the guide that matches best, when it isn't the guide as a whole. */
  part: { id: string; heading: string } | null;
};

/** Words that say nothing about the subject of a question. */
const FILLER = new Set(
  "a an and are be can did do does for from get go have how i in into is it its me my of on or our should so that the their them then there they this to up use we what when where which who why will with you your talentz".split(" "),
);

/** "surveys" and "survey", "copies" and "copy" count as the same word. */
const stem = (w: string) => {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  return w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
};

const words = (text: string) =>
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

export function searchGuides(entries: SearchEntry[], query: string, limit = 12): SearchResult[] {
  const terms = searchTerms(query);
  if (!terms.length) return [];
  const scored = entries.map((e, order) => {
    const title = words(e.title);
    const keywords = words(e.keywords);
    const summary = words(e.summary);
    const parts = e.parts.map((p) => ({ ...p, h: words(p.heading), t: words(p.text) }));
    let score = 0;
    let found = 0;
    const partScores = parts.map(() => 0);
    let whole = 0;
    for (const term of terms) {
      const top = 10 * hit(term, title) + 6 * hit(term, keywords) + 4 * hit(term, summary);
      let best = 0;
      parts.forEach((p, i) => {
        const s = 5 * hit(term, p.h) + hit(term, p.t);
        partScores[i] += s;
        best = Math.max(best, s);
      });
      if (top + best > 0) found++;
      whole += hit(term, title);
      score += top + best;
    }
    const bestPart = partScores.indexOf(Math.max(...partScores));
    const part = whole < terms.length && partScores[bestPart] >= 1 ? parts[bestPart] : null;
    return { e, order, found, score, part };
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
