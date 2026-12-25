/** Words for recommend scores and choice questions, shared by the results page, share links and slides. */
import { type Band, BANDS, BATCH, type ExtraFigure } from "@/lib/privacy/extras";

const BAND_LABELS: Record<Band, string> = { high: "9 or 10: likely to recommend", middle: "7 or 8: in between", low: "0 to 6: unlikely to recommend" };

export const bandRows = (bands: Record<Band, number>) => BANDS.map((b) => ({ label: BAND_LABELS[b], count: bands[b] }));

/** "+25", "−8" or "0", with a true minus sign. */
export const signedScore = (score: number) => (score > 0 ? `+${score}` : score < 0 ? `\u2212${-score}` : "0");

export const percent = (count: number, of: number) => Math.round((count / of) * 100);
export const ofPeople = (count: number, of: number) => `${count} of ${of} (${percent(count, of)}%)`;

export const WHAT_THE_SCORE_IS = "The percentage of answers that were 9 or 10, minus the percentage that were 0 to 6.";

export const HIDDEN_CHOICES =
  "Choices marked \u201cNot shown\u201d were picked by fewer than 5 people, or would let someone work out a choice that was. The rest of the people chose one of those, or preferred not to say.";

/** Said when the figures are about only some of the people who answered. */
export const fromSome = (from: number) =>
  `These are the answers of ${from} people, not everyone. Each person is counted in one set of figures only, so that nobody can be worked out by comparing two. ${BATCH} or more new people get figures of their own.`;

export const notShown = (state: Exclude<ExtraFigure["state"], "ready">) =>
  ({
    waiting: "Shown when the survey closes. Until then, small changes could point to the latest person to answer.",
    collecting: `Shown once ${BATCH} people's answers are in the results, or when the survey closes.`,
    withheld: "Not shown. Either fewer than 5 people answered this question, or a figure could point to a few of them.",
  })[state];
