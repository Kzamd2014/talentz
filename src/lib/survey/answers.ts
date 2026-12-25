/**
 * Respondent answers: their shape, and checking them against the questions.
 * Pure functions, shared by the server and tests.
 */

import { RECOMMEND_MAX } from "@/lib/privacy/extras";

export const COMMENT_MAX = 2000;

export type Answer = { rating?: number | null; dontKnow?: boolean; comment?: string | null; /** A 0-10 score, or the place of the option picked. */ choice?: number | null };
export type Answers = Record<string, Answer>;

export type SurveyItem = {
  id: string;
  type: "rating" | "comment" | "recommend" | "choice";
  text: string;
  /** For a recommend score or a choice, `dontKnow` means "Prefer not to say", which is always offered. */
  allowDontKnow: boolean;
  /** The choices, for a single-choice question. */
  options?: string[];
};

export type CleanAnswer = { itemId: string; rating: number | null; dontKnow: boolean; comment: string | null; /** Only on answers to a recommend or choice question. */ choice?: number | null };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The highest answer a recommend or choice question takes; the lowest is 0. */
const highest = (item: SurveyItem) => (item.type === "recommend" ? RECOMMEND_MAX : (item.options?.length ?? 0) - 1);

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
    } else if (item.type === "recommend" || item.type === "choice") {
      const choice = raw.choice;
      if (raw.dontKnow === true) clean.push({ itemId: item.id, rating: null, dontKnow: true, comment: null, choice: null });
      else if (typeof choice === "number" && Number.isInteger(choice) && choice >= 0 && choice <= highest(item)) {
        clean.push({ itemId: item.id, rating: null, dontKnow: false, comment: null, choice });
      }
    } else {
      const comment = typeof raw.comment === "string" ? raw.comment.trim().slice(0, COMMENT_MAX) : "";
      if (comment) clean.push({ itemId: item.id, rating: null, dontKnow: false, comment });
    }
  }
  return clean;
}

/** Statements and questions still unanswered. Open questions are optional. */
export function missingAnswers(items: SurveyItem[], answers: CleanAnswer[]): SurveyItem[] {
  const answered = new Set(answers.map((a) => a.itemId));
  return items.filter((i) => i.type !== "comment" && !answered.has(i.id));
}
