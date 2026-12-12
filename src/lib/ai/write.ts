/**
 * What the AI is asked to write: comment themes and a draft action plan.
 * Pure functions around an AiClient, so tests use a stand-in. Every answer is
 * checked before it is used; anything unusable throws, and the caller shows
 * the non-AI result instead.
 *
 * Only overall results are ever sent: never group breakdowns, never anything
 * for an assessment under the anonymity floor (callers get the data from
 * getResults, which withholds it). Comments have names and contact details
 * removed first.
 */
import type { ActionPlanContent, AiThemesContent } from "@/db/schema";
import { MAX_ITEMS, validatePlan } from "@/lib/plan/draft";
import type { CompetencyScore } from "@/lib/scoring/score";
import { type AiClient, AiError, AI_TIMEOUT_MS, parseJson } from "./provider";
import { redact } from "./redact";

export type AiTheme = AiThemesContent["themes"][number];

export const MAX_AI_THEMES = 8;
export const MAX_QUOTES = 3;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const ids = (v: unknown, size: number) =>
  Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= size))] : [];

/** Run one AI request, giving up after the timeout. */
async function ask(client: AiClient, system: string, prompt: string, schema: Record<string, unknown>, timeoutMs: number) {
  const signal = AbortSignal.timeout(timeoutMs);
  const answer = client.completeJson({ system, prompt, schema, signal });
  const timeout = new Promise<never>((_, reject) =>
    signal.addEventListener("abort", () => reject(new AiError("The AI took too long.")), { once: true }),
  );
  return parseJson(await Promise.race([answer, timeout]));
}

const THEMES_SCHEMA = {
  type: "object",
  properties: {
    themes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          summary: { type: "string" },
          commentIds: { type: "array", items: { type: "integer" } },
          quoteIds: { type: "array", items: { type: "integer" } },
        },
        required: ["name", "summary", "commentIds", "quoteIds"],
        additionalProperties: false,
      },
    },
  },
  required: ["themes"],
  additionalProperties: false,
};

const THEMES_SYSTEM = `You help an in-house organization development practitioner understand open comments from an anonymous team survey.
Group the comments into between 2 and ${MAX_AI_THEMES} themes. For each theme give:
- name: a short, plain-language name (2 to 5 words).
- summary: one or two calm, neutral sentences on what people said, written for a report shown to leaders. Do not guess who wrote anything.
- commentIds: the numbers of every comment that belongs to the theme. A comment can be in more than one theme.
- quoteIds: up to ${MAX_QUOTES} of those numbers whose comments show the theme best.
Names were replaced with [name] before you received the comments. Never try to work out who anyone is.`;

/** AI-written themes for a list of comments. Quotes are the original comment text. */
export async function writeThemes(
  client: AiClient,
  comments: { question: string; text: string }[],
  knownNames: string[] = [],
  timeoutMs = AI_TIMEOUT_MS,
): Promise<AiTheme[]> {
  if (comments.length === 0) throw new AiError("There are no comments.");
  const prompt = comments.map((c, n) => `[${n + 1}] (${c.question}) ${redact(c.text, knownNames)}`).join("\n");
  const answer = await ask(client, THEMES_SYSTEM, `Comments:\n${prompt}`, THEMES_SCHEMA, timeoutMs);
  const raw = isRecord(answer) && Array.isArray(answer.themes) ? answer.themes : [];

  const themes: AiTheme[] = [];
  for (const t of raw.slice(0, MAX_AI_THEMES)) {
    if (!isRecord(t)) continue;
    const name = str(t.name, 80);
    const members = ids(t.commentIds, comments.length);
    if (!name || members.length === 0) continue;
    const quoteIds = ids(t.quoteIds, comments.length).filter((n) => members.includes(n));
    const quotes = (quoteIds.length ? quoteIds : members).slice(0, MAX_QUOTES).map((n) => comments[n - 1].text);
    themes.push({ name, summary: str(t.summary, 500), count: members.length, quotes: [...new Set(quotes)] });
  }
  if (themes.length === 0) throw new AiError("The AI answer had no usable themes.");
  return themes.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, detail: { type: "string" } },
        required: ["title", "detail"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

const PLAN_SYSTEM = `You help an in-house organization development practitioner turn anonymous team survey results into a short action plan.
Write 3 to 5 priorities, most important first. Focus on the largest gaps between scores and targets, and on what the comment themes say.
For each priority give:
- title: a short action, starting with a verb.
- detail: two or three plain sentences: why it matters (quote the score or theme) and one or two practical first steps the team can take in the next 90 days.
Scores are averages on a 1 to 5 scale. Write calmly and plainly, for a report shown to leaders. No HR jargon.`;

export type PlanInput = {
  name: string;
  sectionLabel: string;
  competencies: CompetencyScore[];
  themes: { name: string; count: number; summary?: string }[];
};

/** An AI-drafted plan, checked with the same rules as a practitioner's edits. */
export async function draftPlanWithAi(client: AiClient, input: PlanInput, timeoutMs = AI_TIMEOUT_MS): Promise<ActionPlanContent> {
  const fmt = (n: number | null) => (n === null ? "none" : n.toFixed(2));
  const lines = [
    `Assessment: ${input.name}`,
    `Scores by ${input.sectionLabel} (overall, all respondents):`,
    ...input.competencies.map((c) => `- ${c.name}: average ${fmt(c.mean)}, target ${fmt(c.target)}, gap ${fmt(c.gap)}`),
    input.themes.length ? "Comment themes (number of comments):" : "No comments were left.",
    ...input.themes.map((t) => `- ${t.name} (${t.count})${t.summary ? `: ${redact(t.summary)}` : ""}`),
  ];
  const answer = await ask(client, PLAN_SYSTEM, lines.join("\n"), PLAN_SCHEMA, timeoutMs);
  const items = isRecord(answer) && Array.isArray(answer.items) ? answer.items.slice(0, MAX_ITEMS) : [];
  const check = validatePlan({ items });
  if (!check.ok || check.plan.items.length === 0) throw new AiError("The AI answer had no usable plan.");
  return check.plan;
}
