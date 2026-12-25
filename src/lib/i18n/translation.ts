/**
 * A survey's questions in another language: what needs translating, what is
 * missing, and whether people may choose it. Pure functions; the data layer is
 * src/lib/data/translations.ts.
 */
import type { TranslationContent } from "@/db/schema";

export type SourceKind = "title" | "section" | "statement" | "question" | "choice";
/** One text to translate. `key` is "title", "c:<competency id>", "i:<item id>" or "o:<item id>:<place of the option>". */
export type Source = { key: string; kind: SourceKind; text: string };

/** Longest translation of each kind. Other languages often need more room than English. */
export const TRANSLATION_LIMITS: Record<SourceKind, number> = { title: 300, section: 200, statement: 800, question: 800, choice: 300 };

export type TranslationRow = Source & {
  /** The translation, or "" when there is none yet. */
  translation: string;
  /** The words are still exactly what the AI wrote. */
  ai: boolean;
  /** The original has changed since this was translated. */
  changed: boolean;
};

export type TranslationState = {
  rows: TranslationRow[];
  missing: number;
  changed: number;
  ai: number;
  /** Marked as reviewed by a person, with nothing missing or out of date: people can choose this language. */
  ready: boolean;
};

export function translationState(
  sources: Source[],
  content: TranslationContent,
  reviewedAt: Date | null,
  /** After a survey opens only its title can still change, and a new title must not take a language away half way. */
  opened: boolean,
): TranslationState {
  const rows = sources.map((s): TranslationRow => {
    const entry = Object.hasOwn(content, s.key) ? content[s.key] : undefined;
    return {
      ...s,
      translation: entry?.text ?? "",
      ai: Boolean(entry?.ai),
      changed: Boolean(entry?.text) && entry!.from !== s.text && !(opened && s.kind === "title"),
    };
  });
  const count = (test: (r: TranslationRow) => boolean) => rows.filter(test).length;
  const missing = count((r) => !r.translation);
  const changed = count((r) => r.changed);
  return { rows, missing, changed, ai: count((r) => r.ai), ready: reviewedAt !== null && rows.length > 0 && missing === 0 && changed === 0 };
}

export type EditResult = { ok: true; content: TranslationContent } | { ok: false; errors: Record<string, string> };

/**
 * Apply what the practitioner typed. Unknown keys are ignored. Marking it as
 * reviewed says a person has read every line beside its original, so nothing
 * may be missing and every line then counts as matching the original as it is.
 */
export function applyEdits(sources: Source[], before: TranslationContent, typed: Record<string, unknown>, reviewed: boolean): EditResult {
  const errors: Record<string, string> = {};
  const content: TranslationContent = {};
  for (const s of sources) {
    const old = Object.hasOwn(before, s.key) ? before[s.key] : undefined;
    const raw = Object.hasOwn(typed, s.key) ? typed[s.key] : old?.text;
    const text = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
    if (text.length > TRANSLATION_LIMITS[s.kind]) errors[s.key] = `Keep this under ${TRANSLATION_LIMITS[s.kind]} characters.`;
    if (text && s.text.includes("{name}") !== text.includes("{name}")) {
      errors[s.key] = s.text.includes("{name}")
        ? "Keep {name} exactly as it is, where the person's first name should go."
        : "Only use {name} where the original has it.";
    }
    if (!text) {
      if (reviewed) errors[s.key] = "Add a translation, or save it as a draft for now.";
      continue;
    }
    const same = old?.text === text;
    content[s.key] = {
      from: same && !reviewed ? old.from : s.text,
      text,
      // Once a person has read it beside the original, it is no longer just the AI's.
      ...(same && old.ai && !reviewed ? { ai: true } : {}),
    };
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, content };
}

/** The lines the AI may write: those with no translation, or whose original has changed since. Never a person's up-to-date words. */
export const linesToDraft = (rows: TranslationRow[]): TranslationRow[] => rows.filter((r) => !r.translation || r.changed);

/** Add AI drafts to those lines only, checked again against the translation as it is now. */
export function applyAiDraft(sources: Source[], before: TranslationContent, sent: Source[], drafts: Map<string, string>): TranslationContent {
  const open = new Set(linesToDraft(translationState(sources, before, null, false).rows).map((r) => r.key));
  const content = { ...before };
  for (const s of sent) {
    const text = drafts.get(s.key);
    if (text && open.has(s.key)) content[s.key] = { from: s.text, text, ai: true };
  }
  return content;
}
