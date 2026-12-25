/**
 * Template packs: templates as a JSON file someone can share, and the checks
 * a file has to pass before anything in it is shown or saved. Pure functions.
 *
 * A pack is data only. Files come from strangers, so nothing in one is
 * trusted: every field is read by name, checked and copied into a new object;
 * anything else in the file is dropped. The format is described for people in
 * docs/template-packs.md.
 */
import type { ExtraQuestion, TemplateContent } from "@/db/schema";
import { LIMITS, optionProblems, TARGET_MAX, TARGET_MIN } from "@/lib/builder/draft";

export const PACK_FORMAT = "talentz-template-pack";
export const PACK_VERSION = 1;
export const PACK_LIMITS = {
  bytes: 500_000,
  templates: 20,
  suggestedActions: 10,
  license: 500,
} as const;

/** A template as the library stores it, without its id or owner. */
export type PackTemplate = {
  name: string;
  description: string;
  kind: "competency" | "pulse";
  license: string | null;
  content: TemplateContent & { audience: "team" | "360" };
};

export type ParsedPack =
  | {
      ok: true;
      templates: PackTemplate[];
      /** Things worth a look before importing, one list per template. */
      notes: string[][];
    }
  | { ok: false; errors: string[] };

/** Matches {name}, which 360 statements use for the person's first name. */
const NAME_SLOT = "{name}";
const LINK_OR_EMAIL = /\bhttps?:\/\/|\bwww\.|[\p{L}\p{N}_.+-]@[\p{L}\p{N}-]+\.[\p{L}\p{N}]/iu;
const MAX_ERRORS = 10;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * One line of plain text. Control characters, broken ones the database can't
 * hold, and invisible ones that can reorder or hide text are removed, so what
 * the preview shows is what people (and any AI provider) get. The two joiners
 * some scripts need stay, one at a time, and don't count as text by themselves.
 */
export function plainText(v: unknown): string {
  if (typeof v !== "string") return "";
  const clean = v
    .replace(/(?![\u200c\u200d])[\p{Default_Ignorable_Code_Point}\p{Cs}]/gu, "")
    .replace(/([\u200c\u200d])[\u200c\u200d]+/g, "$1")
    .replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ")
    .normalize("NFC")
    .trim();
  return /[^\s\u200c\u200d]/.test(clean) ? clean : "";
}

/** Every piece of text in a template that respondents or practitioners will read, except the license. */
export function mapTexts(t: PackTemplate, change: (text: string) => string): PackTemplate {
  return {
    ...t,
    name: change(t.name),
    description: change(t.description),
    content: {
      audience: t.content.audience,
      ...(t.content.ongoing ? { ongoing: true } : {}),
      competencies: t.content.competencies.map((c) => ({
        ...c,
        name: change(c.name),
        ...(c.description ? { description: change(c.description) } : {}),
        items: c.items.map((i) => ({ ...i, text: change(i.text) })),
        ...(c.suggestions ? { suggestions: c.suggestions.map(change) } : {}),
      })),
      ...(t.content.extraQuestions
        ? { extraQuestions: t.content.extraQuestions.map((q) => ({ ...q, text: change(q.text), ...(q.type === "choice" ? { options: q.options.map(change) } : {}) }) as ExtraQuestion) }
        : {}),
      commentQuestions: t.content.commentQuestions.map(change),
    },
  };
}

export function countStatements(content: TemplateContent) {
  return content.competencies.reduce((n, c) => n + c.items.length, 0);
}

/** The file for these templates. Holds only the fields listed here. */
export function serializePack(templates: PackTemplate[]): string {
  return `${JSON.stringify(
    {
      format: PACK_FORMAT,
      version: PACK_VERSION,
      templates: templates.map((t) => ({
        name: t.name,
        description: t.description,
        for: t.content.audience === "360" ? "360" : "survey",
        ...(t.content.ongoing ? { ongoing: true } : {}),
        sectionsAre: t.kind === "competency" ? "competencies" : "themes",
        license: t.license,
        sections: t.content.competencies.map((c) => ({
          name: c.name,
          description: c.description ?? "",
          target: c.targetLevel ?? null,
          statements: c.items.map((i) => ({ text: i.text, allowDontKnow: i.allowDontKnow ?? true })),
          suggestedActions: c.suggestions ?? [],
        })),
        ...(t.content.extraQuestions?.length
          ? { moreQuestions: t.content.extraQuestions.map((q) => (q.type === "choice" ? { type: q.type, text: q.text, choices: q.options } : { type: q.type, text: q.text })) }
          : {}),
        openQuestions: t.content.commentQuestions,
      })),
    },
    null,
    2,
  )}\n`;
}

/** Read a pack file. Returns cleaned copies, or what's wrong with it in plain words. */
export function parsePack(file: unknown): ParsedPack {
  const fail = (error: string): ParsedPack => ({ ok: false, errors: [error] });
  if (typeof file !== "string" || !file.trim()) return fail("Choose a Talentz template file.");
  if (new TextEncoder().encode(file).length > PACK_LIMITS.bytes) return fail("That file is too big. A template file can be up to 500 KB.");
  let raw: unknown;
  try {
    raw = JSON.parse(file.replace(/^\ufeff/, ""));
  } catch {
    return fail("That isn't a Talentz template file, or it was damaged on the way. Ask for it again.");
  }
  if (!isRecord(raw) || raw.format !== PACK_FORMAT) return fail("That isn't a Talentz template file.");
  if (raw.version !== PACK_VERSION) return fail("That file was made by a different version of Talentz, so it can't be read here.");
  if (!Array.isArray(raw.templates) || raw.templates.length === 0) return fail("That file has no templates in it.");
  if (raw.templates.length > PACK_LIMITS.templates) return fail(`Import up to ${PACK_LIMITS.templates} templates at a time.`);

  const errors: string[] = [];
  const notes: string[][] = [];
  const templates = raw.templates.map((t, i) => readTemplate(t, `Template ${i + 1}`, errors, notes));
  if (errors.length) {
    const unique = [...new Set(errors)];
    const more = unique.length - MAX_ERRORS;
    return { ok: false, errors: more > 0 ? [...unique.slice(0, MAX_ERRORS), `And ${more} more.`] : unique };
  }
  return { ok: true, templates, notes };
}

function readTemplate(input: unknown, position: string, errors: string[], allNotes: string[][]): PackTemplate {
  const t = isRecord(input) ? input : {};
  const name = plainText(t.name);
  const label = name && name.length <= LIMITS.name ? `"${name}"` : position;
  const problem = (text: string) => void errors.push(`${label}: ${text}`);

  /** Text that must fit; empty is a problem only when required. */
  const text = (v: unknown, what: string, max: number, required = true) => {
    const clean = plainText(v);
    if (!clean && required) problem(`${what} is empty.`);
    if (clean.length > max) problem(`${what} is too long (${max} characters at most).`);
    // Cut to size even though it's refused, so nothing after this works on a huge text.
    return clean.slice(0, max);
  };
  const list = (v: unknown, what: string, max: number): unknown[] => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) {
      problem(`${what} can't be read.`);
      return [];
    }
    if (v.length > max) problem(`${what}: at most ${max}.`);
    return v.slice(0, max);
  };

  text(t.name, "the name", LIMITS.name);
  const description = text(t.description, "the description", LIMITS.description, false);
  const license = text(t.license, "the license", PACK_LIMITS.license, false) || null;
  if (t.for !== "survey" && t.for !== "360") problem("it doesn't say whether it is for a survey or a 360.");
  if (t.sectionsAre !== "competencies" && t.sectionsAre !== "themes") problem("it doesn't say whether its sections are competencies or themes.");
  const audience = t.for === "360" ? ("360" as const) : ("team" as const);

  const competencies = list(t.sections, "sections", LIMITS.competencies).map((rawSection, i) => {
    const s = isRecord(rawSection) ? rawSection : {};
    const where = `section ${i + 1}`;
    const sectionName = text(s.name, `the name of ${where}`, LIMITS.competencyName);
    const about = text(s.description, `the description of ${where}`, LIMITS.description, false);
    let targetLevel: number | undefined;
    if (s.target !== null && s.target !== undefined) {
      const n = s.target;
      if (typeof n !== "number" || n < TARGET_MIN || n > TARGET_MAX || Math.round(n * 2) !== n * 2) {
        problem(`the target of ${where} must be between 1 and 5, in half steps.`);
      } else targetLevel = n;
    }
    const items = list(s.statements, `statements in ${where}`, LIMITS.itemsPerCompetency).map((rawItem, n) => {
      const it = isRecord(rawItem) ? rawItem : {};
      return { text: text(it.text, `statement ${n + 1} in ${where}`, LIMITS.itemText), allowDontKnow: it.allowDontKnow !== false };
    });
    if (!items.length) problem(`${where} has no statements.`);
    const suggestions = list(s.suggestedActions, `suggested actions in ${where}`, PACK_LIMITS.suggestedActions).map((a, n) =>
      text(a, `suggested action ${n + 1} in ${where}`, LIMITS.itemText),
    );
    return {
      name: sectionName,
      ...(about ? { description: about } : {}),
      ...(targetLevel === undefined ? {} : { targetLevel }),
      items,
      ...(suggestions.length ? { suggestions } : {}),
    };
  });
  const extraQuestions = list(t.moreQuestions, "recommend and choice questions", LIMITS.extraQuestions).map((raw, n): ExtraQuestion => {
    const q = isRecord(raw) ? raw : {};
    const where = `recommend or choice question ${n + 1}`;
    if (q.type !== "recommend" && q.type !== "choice") problem(`${where} doesn't say which kind it is.`);
    const asked = text(q.text, where, LIMITS.itemText);
    if (q.type !== "choice") return { type: "recommend", text: asked };
    const options = list(q.choices, `the choices of ${where}`, LIMITS.options).map((o) => plainText(o).slice(0, LIMITS.optionText + 1));
    for (const p of optionProblems(options)) problem(`${where}: ${p}`);
    return { type: "choice", text: asked, options };
  });
  if (audience === "360" && extraQuestions.length) problem("it is for a 360, which can't have recommend or choice questions.");
  const commentQuestions = list(t.openQuestions, "open questions", LIMITS.commentQuestions).map((q, n) =>
    text(q, `open question ${n + 1}`, LIMITS.itemText),
  );
  if (!competencies.length && !extraQuestions.length && !commentQuestions.length) problem("it has no questions.");

  const template: PackTemplate = {
    name,
    description,
    // Only competency sets can start a 360.
    kind: audience === "360" || t.sectionsAre === "competencies" ? "competency" : "pulse",
    license,
    content: { audience, ...(audience === "team" && t.ongoing === true ? { ongoing: true } : {}), competencies, ...(extraQuestions.length ? { extraQuestions } : {}), commentQuestions },
  };
  allNotes.push(notesFor(template, problem));
  return template;
}

function notesFor(t: PackTemplate, problem: (text: string) => void): string[] {
  const notes: string[] = [];
  const asked = [...t.content.competencies.flatMap((c) => c.items.map((i) => i.text)), ...(t.content.extraQuestions ?? []).flatMap((q) => [q.text, ...(q.type === "choice" ? q.options : [])]), ...t.content.commentQuestions];
  const named = asked.some((q) => q.includes(NAME_SLOT));
  if (t.content.audience === "360") {
    if (!named) notes.push("None of its statements name the person. In a 360, {name} in a statement becomes their first name.");
  } else if (named) problem("it is for a survey, but some statements use {name}, which only works in a 360.");
  let links = false;
  mapTexts(t, (text) => {
    links ||= LINK_OR_EMAIL.test(text);
    return text;
  });
  if (links) notes.push("It contains a web or email address. Check you trust it before people see it in a survey.");
  if (!t.license) notes.push("It doesn't say who wrote it or on what terms you may use it. Ask whoever sent it.");
  return notes;
}
