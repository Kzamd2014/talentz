import type { Answer, Answers } from "./answers";

const lines = (text: string) => text.replace(/\r\n?/g, "\n");

/**
 * On a slow phone the questions show before the page is ready to listen, so people start answering.
 * Those answers are in the form's fields and nowhere else. This reads them back: every field that
 * doesn't match the answers the page started with.
 */
export function earlyAnswers(form: HTMLFormElement, items: { id: string; type: string }[], initial: Answers): Answers {
  const early: Answers = {};
  const types = new Map(items.map((i) => [`q-${i.id}`, i]));
  for (const field of form.elements) {
    if (field instanceof HTMLTextAreaElement) {
      const item = types.get(field.id);
      if (item && lines(field.value) !== lines(initial[item.id]?.comment ?? "")) early[item.id] = { comment: field.value };
    } else if (field instanceof HTMLInputElement && field.type === "radio" && field.checked) {
      const item = types.get(field.name);
      if (!item) continue;
      const answer: Answer =
        field.value === "dk" || field.value === "none" ? { dontKnow: true } : item.type === "rating" ? { rating: Number(field.value) } : { choice: Number(field.value) };
      const before = initial[item.id];
      const same = answer.dontKnow ? before?.dontKnow : !before?.dontKnow && (before?.rating ?? null) === (answer.rating ?? null) && (before?.choice ?? null) === (answer.choice ?? null);
      if (!same) early[item.id] = answer;
    }
  }
  return early;
}
