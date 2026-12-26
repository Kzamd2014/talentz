/** Long lists a page at a time, with a search. Works on rows already read for this organization. */

export type Query = Record<string, string | string[] | undefined>;

export type Paged<T> = {
  /** The rows to show. */
  rows: T[];
  /** What was searched for, or "". */
  find: string;
  page: number;
  pages: number;
  /** Rows that match the search, and rows in all. */
  matches: number;
  total: number;
  /** Rows on a full page. */
  size: number;
  /** Someone searched or changed page to get here. */
  asked: boolean;
};

const MAX_FIND = 100;
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * `text` is what a search looks through. Give it only what the page already
 * shows: in pseudonymous mode a search must not find someone by their name.
 */
export function pageOf<T>(all: T[], query: Query, size: number, text: (row: T) => (string | null | undefined)[]): Paged<T> {
  const find = typeof query.find === "string" ? query.find.trim().slice(0, MAX_FIND) : "";
  const words = plain(find).split(/\s+/).filter(Boolean);
  const matching = words.length
    ? all.filter((row) => {
        const hay = plain(text(row).filter(Boolean).join(" "));
        return words.every((w) => hay.includes(w));
      })
    : all;
  const pages = Math.max(1, Math.ceil(matching.length / size));
  const asked = Number(query.page);
  const page = Number.isInteger(asked) ? Math.min(Math.max(1, asked), pages) : 1;
  return { rows: matching.slice((page - 1) * size, page * size), find, page, pages, matches: matching.length, total: all.length, size, asked: query.find !== undefined || query.page !== undefined };
}

/** A page's address, leaving out what is empty. */
export function pageAddress(path: string, params: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return q ? `${path}?${q}` : path;
}
