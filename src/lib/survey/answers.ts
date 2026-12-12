/**
 * Respondent answers: their shape, and checking them against the questions.
 * Pure functions, shared by the server and tests.
 */

export const COMMENT_MAX = 2000;

export type Answer = { rating?: number | null; dontKnow?: boolean; comment?: string | null };
export type Answers = Record<string, Answer>;

export type SurveyItem = {
  id: string;
  type: "rating" | "comment";
  text: string;
  allowDontKnow: boolean;
};

export type CleanAnswer = { itemId: string; rating: number | null; dontKnow: boolean; comment: string | null };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Keep only answers to this survey's questions, in a valid form. Anything
 * unexpected is dropped rather than trusted. Empty answers are left out.
 */
export function cleanAnswers(items: SurveyItem[], input: unknown): CleanAnswer[] {
  if (!isRecord(input)) return [];
  const clean: CleanAnswer[] = [];
  for (const item of items) {
    const raw = input[item.id];
    if (!isRecord(raw)) continue;
    if (item.type === "rating") {
      const dontKnow = item.allowDontKnow && raw.dontKnow === true;
      const rating = Number(raw.rating);
      const validRating = Number.isInteger(rating) && rating >= 1 && rating <= 5;
      if (dontKnow) clean.push({ itemId: item.id, rating: null, dontKnow: true, comment: null });
      else if (validRating) clean.push({ itemId: item.id, rating, dontKnow: false, comment: null });
    } else {
      const comment = typeof raw.comment === "string" ? raw.comment.trim().slice(0, COMMENT_MAX) : "";
      if (comment) clean.push({ itemId: item.id, rating: null, dontKnow: false, comment });
    }
  }
  return clean;
}

/** Rating statements still unanswered. Open questions are optional. */
export function missingRatings(items: SurveyItem[], answers: CleanAnswer[]): SurveyItem[] {
  const answered = new Set(answers.map((a) => a.itemId));
  return items.filter((i) => i.type === "rating" && !answered.has(i.id));
}
