/**
 * What may be shown for the two question types that aren't statements: a 0-10
 * "would you recommend" score and a single choice from a list. Pure; the
 * floor itself is src/lib/privacy/floor.ts.
 *
 * Everyone together only, never a group or team. The report doesn't say how
 * many people answered the question or chose "Prefer not to say".
 *
 * - A choice shows how many picked it only at the floor or above, and what is
 *   left over (the other choices and "Prefer not to say" together) must be
 *   nobody, or the floor or more. Otherwise the smallest shown choice is left
 *   out too (setsToShow).
 * - The three bands of a recommend score show all together or not at all: each
 *   must be nobody, or the floor or more.
 * - A recommend score shows only when nobody, or the floor or more, chose
 *   "Prefer not to say". A score of 42 from 20 people would otherwise say that
 *   exactly one of them did.
 * - Without its bands, the score shows only when it leaves room for the floor
 *   or more in every band. A score of 92 from 12 people would otherwise say
 *   that exactly one of them wasn't in the top band.
 * - "Too few answered" and "can't be shown safely" look the same, because
 *   telling them apart would narrow down the answers.
 * - Each person is counted in one set of figures only (nextBatch), so there are
 *   never two figures to compare.
 */
import { passesFloor, safeShift, setsToShow } from "./floor";

export const RECOMMEND_MAX = 10;
export type Band = "high" | "middle" | "low";
export const BANDS: Band[] = ["high", "middle", "low"];
/** 9 and 10, 7 and 8, 0 to 6. */
export const bandOf = (score: number): Band => (score >= 9 ? "high" : score >= 7 ? "middle" : "low");

export type AskedExtra = { id: string; text: string } & ({ type: "recommend" } | { type: "choice"; options: string[] });

export type ExtraFigure = {
  id: string;
  text: string;
} & (
  | { type: "recommend" | "choice"; /** Shows at the close; shows at the close or at BATCH people, whichever is first; or nothing can be shown safely. */ state: "waiting" | "collecting" | "withheld" }
  | {
      type: "recommend";
      state: "ready";
      /** How many people it is about, whether or not they answered this question. Can be fewer than the survey's responses (nextBatch). */
      from: number;
      /** Percent in the high band minus percent in the low band, -100 to 100. */
      score: number;
      /** People in each band, or null when a band is too small to show. */
      bands: Record<Band, number> | null;
    }
  | {
      type: "choice";
      state: "ready";
      from: number;
      /** `count` is null when it can't be shown: it may be 0, a few or many. */
      options: { label: string; count: number | null }[];
    }
);

/** Server-only: the responses already counted in a figure anyone may have seen, and the figures. */
export type ExtraReadings = { read: string[]; figures: ExtraFigure[] };

/** After the first figures, the fewest new people that get figures of their own. Far above the floor, or most answers would be hidden. */
export const BATCH = 20;

/**
 * The responses to count now, or null to leave the figures as they are. Each
 * response is counted once, in one set of figures, and never again: two
 * figures that share people could be compared to work out the few between
 * them. This looks only at how many responses there are, never at an answer.
 */
export function nextBatch(included: string[], read: string[], finished: boolean): Set<string> | null {
  const before = new Set(read);
  const unread = included.filter((id) => !before.has(id));
  return unread.length >= BATCH || (finished && !read.length && unread.length) ? new Set(unread) : null;
}

/** Figures for one question from the answers given: a score 0-10, or the place of the option picked. `total` is everyone in the batch. */
export function discloseExtra(q: AskedExtra, picks: number[], total: number): ExtraFigure {
  return q.type === "recommend" ? recommend(q, picks, total) : choice(q, picks, total);
}

function choice(q: Extract<AskedExtra, { type: "choice" }>, picks: number[], total: number): ExtraFigure {
  const counts = q.options.map((_, n) => picks.filter((p) => p === n).length);
  const answered = counts.reduce((a, b) => a + b, 0);
  const shown = setsToShow(
    counts.map((n, key) => ({ key: String(key), n, managers: 0 })),
    { n: total - answered, managers: 0 },
  );
  if (!shown.size) return { id: q.id, text: q.text, type: "choice", state: "withheld" };
  // When the shown choices are everyone, the others are plainly 0.
  const everyone = counts.reduce((sum, n, key) => sum + (shown.has(String(key)) ? n : 0), 0) === total;
  const options = q.options.map((label, n) => ({ label, count: everyone || shown.has(String(n)) ? counts[n] : null }));
  return { id: q.id, text: q.text, type: "choice", state: "ready", from: total, options };
}

/**
 * Whether a score from these people leaves room for the floor or more in every
 * band. One spare, because a split with exactly the floor in the high and low
 * bands and nobody between them would have shown its bands, so a reader could
 * rule it out.
 */
const roomInEveryBand = (net: number, answered: number) => passesFloor(Math.floor((answered - Math.abs(net) - 1) / 2));

function recommend(q: AskedExtra, picks: number[], total: number): ExtraFigure {
  const bands: Record<Band, number> = { high: 0, middle: 0, low: 0 };
  for (const p of picks) bands[bandOf(p)]++;
  const answered = picks.length;
  const net = bands.high - bands.low;
  const showBands = passesFloor(answered) && BANDS.every((b) => safeShift(bands[b]));
  if (!safeShift(total - answered) || (!showBands && !roomInEveryBand(net, answered))) return { id: q.id, text: q.text, type: "recommend", state: "withheld" };
  // `|| 0` turns -0 into 0.
  return { id: q.id, text: q.text, type: "recommend", state: "ready", from: total, score: Math.round((net / answered) * 100) || 0, bands: showBands ? bands : null };
}
