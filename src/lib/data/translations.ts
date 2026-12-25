/**
 * Translated questions. The practitioner's functions take the organization id
 * and touch only that organization's surveys and 360s. offeredVersions and
 * offeredLanguages are for the public survey page and emails, whose callers
 * have already checked the link or the organization.
 *
 * People can choose a language only when its translation is ready: marked as
 * reviewed by a person, with nothing missing or out of date.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, competency, item, person, surveyTranslation, type TranslationContent } from "@/db/schema";
import { isLanguageCode, type LanguageCode, toLanguage } from "@/lib/i18n/languages";
import { applyAiDraft, applyEdits, linesToDraft, type Source, type TranslationRow, type TranslationState, translationState } from "@/lib/i18n/translation";
import { startingTranslation } from "@/lib/i18n/template-translations";
import type { AiClient } from "@/lib/ai/provider";
import { translateWithAi } from "@/lib/ai/translate";
import { aiClient } from "./ai";
import { mayName } from "./suggestions";
import type { SurveySection } from "./survey";

type AssessmentKind = "survey" | "feedback_360";

const ownSurvey = (orgId: string, id: string) =>
  and(eq(assessment.orgId, orgId), eq(assessment.id, id));

const optionKey = (itemId: string, n: number) => `o:${itemId}:${n}`;

/** Everything in a survey that needs translating, in the order people see it. */
async function sourcesOf(db: Db, assessmentId: string, survey: { name: string; kind: AssessmentKind }): Promise<Source[]> {
  const comps = await db
    .select({ id: competency.id, name: competency.name })
    .from(competency)
    .where(eq(competency.assessmentId, assessmentId))
    .orderBy(asc(competency.position));
  const items = await db
    .select({ id: item.id, type: item.type, text: item.text, options: item.options, competencyId: item.competencyId })
    .from(item)
    .where(eq(item.assessmentId, assessmentId))
    .orderBy(asc(item.position));
  if (items.length === 0) return [];
  const statement = (i: (typeof items)[number]): Source => ({ key: `i:${i.id}`, kind: "statement", text: i.text });
  return [
    // A 360's name is only a code for the person, the same in every language.
    ...(survey.kind === "feedback_360" ? [] : [{ key: "title", kind: "title" as const, text: survey.name }]),
    ...comps.flatMap((c) => {
      const own = items.filter((i) => i.competencyId === c.id && i.type === "rating");
      return own.length ? [{ key: `c:${c.id}`, kind: "section" as const, text: c.name }, ...own.map(statement)] : [];
    }),
    ...items.flatMap((i): Source[] =>
      i.type === "recommend" || i.type === "choice"
        ? [{ key: `i:${i.id}`, kind: "question", text: i.text }, ...(i.options ?? []).map((o, n): Source => ({ key: optionKey(i.id, n), kind: "choice", text: o }))]
        : [],
    ),
    ...items.filter((i) => i.type === "comment").map((i): Source => ({ key: `i:${i.id}`, kind: "question", text: i.text })),
  ];
}

export type SurveyTranslation = TranslationState & {
  /** Changes when a language is removed and added again. */
  id: string;
  language: LanguageCode;
  reviewedAt: Date | null;
  /** People may already be answering in it, or the survey has closed: it can't change any more. */
  locked: boolean;
};

export type SurveyLanguages = {
  id: string;
  name: string;
  kind: AssessmentKind;
  status: "draft" | "open" | "closed";
  /** The language the questions are written in. */
  language: LanguageCode;
  hasQuestions: boolean;
  translations: SurveyTranslation[];
};

export async function getSurveyLanguages(db: Db, orgId: string, id: string): Promise<SurveyLanguages | null> {
  const [a] = await db
    .select({ id: assessment.id, name: assessment.name, kind: assessment.kind, status: assessment.status, language: assessment.language })
    .from(assessment)
    .where(ownSurvey(orgId, id));
  if (!a) return null;
  const sources = await sourcesOf(db, id, a);
  const rows = await db.select().from(surveyTranslation).where(eq(surveyTranslation.assessmentId, id)).orderBy(asc(surveyTranslation.createdAt));
  const opened = a.status !== "draft";
  return {
    ...a,
    language: toLanguage(a.language),
    hasQuestions: sources.length > 0,
    translations: rows.flatMap((t) => {
      if (!isLanguageCode(t.language)) return [];
      const state = translationState(sources, t.content, t.reviewedAt, opened);
      return [{ ...state, id: t.id, language: t.language, reviewedAt: t.reviewedAt, locked: a.status === "closed" || (opened && state.ready) }];
    }),
  };
}

/** Say which language the questions are written in. Like the questions, fixed once the survey opens. */
export async function setSurveyLanguage(db: Db, orgId: string, id: string, language: LanguageCode): Promise<"saved" | "not-found" | "not-draft"> {
  return db.transaction(async (tx) => {
    const a = await lockSurvey(tx as unknown as Db, orgId, id);
    if (!a) return "not-found";
    if (a.status !== "draft") return "not-draft";
    await tx.update(assessment).set({ language }).where(eq(assessment.id, id));
    // The questions themselves are now in this language, so it needs no translation.
    await tx.delete(surveyTranslation).where(and(eq(surveyTranslation.assessmentId, id), eq(surveyTranslation.language, language)));
    return "saved";
  });
}

/** Same lock as opening links and submitting, so a translation can't change under them. */
async function lockSurvey(tx: Db, orgId: string, id: string) {
  const [a] = await tx
    .select({ name: assessment.name, kind: assessment.kind, status: assessment.status, language: assessment.language })
    .from(assessment)
    .where(ownSurvey(orgId, id))
    .for("update");
  return a ?? null;
}

export type TranslationChange = "ok" | "not-found" | "locked" | "same-language";

/**
 * Start a translation. Statements still worded as in Talentz's own templates
 * get a first translation to check; everything else starts empty. Adding one that is already there changes nothing.
 */
export async function addTranslation(db: Db, orgId: string, id: string, language: LanguageCode): Promise<TranslationChange> {
  return db.transaction(async (tx) => {
    const a = await lockSurvey(tx as unknown as Db, orgId, id);
    if (!a) return "not-found";
    if (a.status === "closed") return "locked";
    if (a.language === language) return "same-language";
    const content = a.language === "en" ? startingTranslation(await sourcesOf(tx as unknown as Db, id, a), language) : {};
    await tx.insert(surveyTranslation).values({ assessmentId: id, language, content }).onConflictDoNothing();
    return "ok";
  });
}

/** The stored translation, when it may still be changed. */
async function editable(tx: Db, orgId: string, id: string, language: LanguageCode) {
  const a = await lockSurvey(tx, orgId, id);
  if (!a) return "not-found" as const;
  const [row] = await tx
    .select()
    .from(surveyTranslation)
    .where(and(eq(surveyTranslation.assessmentId, id), eq(surveyTranslation.language, language)));
  if (!row) return "not-found" as const;
  const sources = await sourcesOf(tx, id, a);
  const opened = a.status !== "draft";
  if (a.status === "closed" || (opened && translationState(sources, row.content, row.reviewedAt, opened).ready)) return "locked" as const;
  return { row, sources };
}

export async function removeTranslation(db: Db, orgId: string, id: string, language: LanguageCode): Promise<TranslationChange> {
  return db.transaction(async (tx) => {
    const found = await editable(tx as unknown as Db, orgId, id, language);
    if (typeof found === "string") return found;
    await tx.delete(surveyTranslation).where(eq(surveyTranslation.id, found.row.id));
    return "ok";
  });
}

export type SaveTranslationResult = { ok: true } | { ok: false; reason: "not-found" | "locked" } | { ok: false; reason: "errors"; errors: Record<string, string> };

/**
 * Save what the practitioner typed. `reviewed` puts the language on offer;
 * saving as a draft takes it off again until someone reviews the new words.
 */
export async function saveTranslation(
  db: Db,
  orgId: string,
  id: string,
  language: LanguageCode,
  typed: Record<string, unknown>,
  reviewed: boolean,
): Promise<SaveTranslationResult> {
  return db.transaction(async (tx) => {
    const found = await editable(tx as unknown as Db, orgId, id, language);
    if (typeof found === "string") return { ok: false, reason: found };
    const edit = applyEdits(found.sources, found.row.content, typed, reviewed);
    if (!edit.ok) return { ok: false, reason: "errors", errors: edit.errors };
    await tx
      .update(surveyTranslation)
      .set({ content: edit.content, reviewedAt: reviewed ? new Date() : null })
      .where(eq(surveyTranslation.id, found.row.id));
    return { ok: true };
  });
}

async function namesSubject(db: Db, assessmentId: string) {
  const [who] = await db
    .select({ name: person.name, email: person.email })
    .from(assessment)
    .innerJoin(person, eq(person.id, assessment.subjectPersonId))
    .where(eq(assessment.id, assessmentId));
  return mayName(who?.name ?? "", who?.email ?? "");
}

export type DraftResult = { ok: true; drafted: number; rows: TranslationRow[] } | { ok: false; reason: "not-found" | "locked" | "no-ai" | "nothing-to-do" | "failed" };

/**
 * Fill the empty and out-of-date lines with the organization's own AI, as a
 * draft nobody can choose until a person has reviewed it.
 */
export async function draftTranslation(db: Db, orgId: string, id: string, language: LanguageCode, client?: AiClient): Promise<DraftResult> {
  const survey = await getSurveyLanguages(db, orgId, id);
  const before = survey?.translations.find((t) => t.language === language);
  if (!survey || !before) return { ok: false, reason: "not-found" };
  if (before.locked) return { ok: false, reason: "locked" };
  const todo = linesToDraft(before.rows);
  // A 360 person's name typed into a statement, instead of {name}, never goes to the AI: that line stays empty.
  const named = survey.kind === "feedback_360" ? await namesSubject(db, id) : () => false;
  const lines = todo.filter((r) => !named(r.text));
  if (!lines.length) return { ok: false, reason: "nothing-to-do" };
  const ai = await aiClient(db, orgId, client);
  if (!ai) return { ok: false, reason: "no-ai" };
  let drafts: Map<string, string>;
  try {
    drafts = await translateWithAi(ai, lines, survey.language, language);
  } catch (error) {
    console.error("AI translation failed:", error instanceof Error ? error.message : error);
    return { ok: false, reason: "failed" };
  }
  // The AI takes a while, so look again before writing.
  return db.transaction(async (tx) => {
    const found = await editable(tx as unknown as Db, orgId, id, language);
    if (typeof found === "string") return { ok: false, reason: found };
    const content = applyAiDraft(found.sources, found.row.content, lines, drafts);
    await tx.update(surveyTranslation).set({ content, reviewedAt: null }).where(eq(surveyTranslation.id, found.row.id));
    return { ok: true, drafted: drafts.size, rows: translationState(found.sources, content, null, false).rows };
  });
}

/** Copy a round's translations to its next round, matched by the new ids. They stay reviewed: the words are the same. */
export async function copyTranslations(tx: Db, fromId: string, toId: string, newIds: Map<string, string>) {
  const rows = await tx.select().from(surveyTranslation).where(eq(surveyTranslation.assessmentId, fromId));
  for (const t of rows) {
    const content: TranslationContent = {};
    for (const [key, entry] of Object.entries(t.content)) {
      const [kind, oldId, ...rest] = key.split(":");
      const id = oldId && newIds.get(oldId);
      if (key === "title") content.title = entry;
      else if (id) content[[kind, id, ...rest].join(":")] = entry;
    }
    await tx.insert(surveyTranslation).values({ assessmentId: toId, language: t.language, content, reviewedAt: t.reviewedAt });
  }
}

// --- For the survey page and emails ---------------------------------------

export type OfferedVersion = { language: LanguageCode; title: string; sections: SurveySection[] };

/** The survey in each language people can choose, the one it was written in first. */
export async function offeredVersions(db: Db, assessmentId: string, sections: SurveySection[], { drafts = false } = {}): Promise<(OfferedVersion & { reviewed: boolean })[]> {
  const [a] = await db
    .select({ name: assessment.name, kind: assessment.kind, status: assessment.status, language: assessment.language })
    .from(assessment)
    .where(eq(assessment.id, assessmentId));
  if (!a) return [];
  const main = { language: toLanguage(a.language), title: a.name, sections, reviewed: true };
  const rows = await db.select().from(surveyTranslation).where(eq(surveyTranslation.assessmentId, assessmentId)).orderBy(asc(surveyTranslation.createdAt));
  if (!rows.length) return [main];
  const sources = await sourcesOf(db, assessmentId, a);
  return [
    main,
    ...rows.flatMap((t) => {
      if (!isLanguageCode(t.language) || t.language === main.language) return [];
      const state = translationState(sources, t.content, t.reviewedAt, a.status !== "draft");
      // Drafts are for the practitioner's preview only, and only once complete.
      if (!state.ready && !(drafts && state.missing === 0)) return [];
      const text = (key: string, original: string) => t.content[key]?.text ?? original;
      return [
        {
          language: t.language,
          title: text("title", a.name),
          reviewed: state.ready,
          sections: sections.map((s) => ({
            ...s,
            name: s.name === null ? null : text(`c:${s.id}`, s.name),
            items: s.items.map((i) => ({
              ...i,
              text: text(`i:${i.id}`, i.text),
              ...(i.options ? { options: i.options.map((o, n) => text(optionKey(i.id, n), o)) } : {}),
            })),
          })),
        },
      ];
    }),
  ];
}

/** Only the languages and titles, for emails and for deciding whether the comment rule applies. */
export async function offeredLanguages(db: Db, assessmentId: string): Promise<{ language: LanguageCode; title: string }[]> {
  return (await offeredVersions(db, assessmentId, [])).map(({ language, title }) => ({ language, title }));
}
