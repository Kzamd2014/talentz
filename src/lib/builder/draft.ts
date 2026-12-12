/**
 * The editable shape of an assessment in the builder, and its validation.
 * Pure functions only, so they can be used on the server and in tests.
 */

export const LIMITS = {
  name: 200,
  competencyName: 120,
  description: 1000,
  itemText: 500,
  competencies: 30,
  itemsPerCompetency: 30,
  commentQuestions: 10,
} as const;

export const TARGET_MIN = 1;
export const TARGET_MAX = 5;

export type DraftItem = { id: string; text: string; allowDontKnow: boolean };

export type DraftCompetency = {
  id: string;
  name: string;
  description: string;
  /** 1-5, in steps of 0.5, or null for no target. */
  targetLevel: number | null;
  items: DraftItem[];
};

export type DraftComment = { id: string; text: string };

export type AssessmentDraft = {
  name: string;
  competencies: DraftCompetency[];
  commentQuestions: DraftComment[];
};

export type ValidationResult =
  | { ok: true; draft: AssessmentDraft }
  | { ok: false; errors: string[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const cleanText = (v: unknown) =>
  typeof v === "string" ? v.trim().replace(/[ \t]+/g, " ") : "";

/**
 * Check a draft sent from the browser. Returns a cleaned copy, or plain-language
 * errors. Never trusts the shape of the input.
 */
export function validateDraft(input: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(input)) return { ok: false, errors: ["Something went wrong. Reload the page and try again."] };

  const seenIds = new Set<string>();
  const checkId = (id: unknown): string => {
    if (typeof id !== "string" || !UUID.test(id) || seenIds.has(id)) {
      errors.push("Something went wrong. Reload the page and try again.");
      return "";
    }
    seenIds.add(id);
    return id.toLowerCase();
  };

  const name = cleanText(input.name);
  if (!name) errors.push("Give the assessment a name.");
  else if (name.length > LIMITS.name) errors.push(`Keep the assessment name under ${LIMITS.name} characters.`);

  const rawCompetencies = Array.isArray(input.competencies) ? input.competencies : [];
  if (rawCompetencies.length > LIMITS.competencies) {
    errors.push(`Use at most ${LIMITS.competencies} competencies or themes.`);
  }

  const competencies: DraftCompetency[] = rawCompetencies.slice(0, LIMITS.competencies).map((raw, index) => {
    const c = isRecord(raw) ? raw : {};
    const label = cleanText(c.name) || `Section ${index + 1}`;
    const compName = cleanText(c.name);
    if (!compName) errors.push(`Section ${index + 1} needs a name.`);
    else if (compName.length > LIMITS.competencyName) errors.push(`Keep the name of "${label}" under ${LIMITS.competencyName} characters.`);

    const description = cleanText(c.description);
    if (description.length > LIMITS.description) errors.push(`Keep the description of "${label}" under ${LIMITS.description} characters.`);

    let targetLevel: number | null = null;
    if (c.targetLevel !== null && c.targetLevel !== undefined && c.targetLevel !== "") {
      const t = Number(c.targetLevel);
      if (!Number.isFinite(t) || t < TARGET_MIN || t > TARGET_MAX || Math.round(t * 2) !== t * 2) {
        errors.push(`The target for "${label}" must be between 1 and 5.`);
      } else targetLevel = t;
    }

    const rawItems = Array.isArray(c.items) ? c.items : [];
    if (rawItems.length === 0) errors.push(`Add at least one statement to "${label}".`);
    if (rawItems.length > LIMITS.itemsPerCompetency) errors.push(`Use at most ${LIMITS.itemsPerCompetency} statements in "${label}".`);

    const items: DraftItem[] = rawItems.slice(0, LIMITS.itemsPerCompetency).map((rawItem, i) => {
      const it = isRecord(rawItem) ? rawItem : {};
      const text = cleanText(it.text);
      if (!text) errors.push(`Statement ${i + 1} in "${label}" is empty.`);
      else if (text.length > LIMITS.itemText) errors.push(`Statement ${i + 1} in "${label}" is too long.`);
      return { id: checkId(it.id), text, allowDontKnow: it.allowDontKnow !== false };
    });

    return { id: checkId(c.id), name: compName, description, targetLevel, items };
  });

  const rawComments = Array.isArray(input.commentQuestions) ? input.commentQuestions : [];
  if (rawComments.length > LIMITS.commentQuestions) errors.push(`Use at most ${LIMITS.commentQuestions} open questions.`);
  const commentQuestions: DraftComment[] = rawComments.slice(0, LIMITS.commentQuestions).map((raw, i) => {
    const q = isRecord(raw) ? raw : {};
    const text = cleanText(q.text);
    if (!text) errors.push(`Open question ${i + 1} is empty.`);
    else if (text.length > LIMITS.itemText) errors.push(`Open question ${i + 1} is too long.`);
    return { id: checkId(q.id), text };
  });

  if (competencies.length === 0 && commentQuestions.length === 0) {
    errors.push("Add at least one competency or theme, or an open question.");
  }

  const unique = [...new Set(errors)];
  return unique.length ? { ok: false, errors: unique } : { ok: true, draft: { name, competencies, commentQuestions } };
}
