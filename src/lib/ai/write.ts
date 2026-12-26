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
import type { ActionPlanContent, AiThemesContent, ChangePlanContent } from "@/db/schema";
import { type ChangePlanInputs, MAX_CHANGE_ITEMS, needsWinningOver, validateChangePlan } from "@/lib/changes/plan";
import { influenceWord, supportWord } from "@/lib/stakeholders/validate";
import { MAX_ITEMS, validatePlan } from "@/lib/plan/draft";
import { countFor } from "@/lib/privacy/floor";
import type { SummaryInput } from "@/lib/feedback/summary";
import type { CompetencyScore } from "@/lib/scoring/score";
import { type AiClient, AiError, AI_TIMEOUT_MS, parseJson } from "./provider";
import { redact, redactor } from "./redact";

export type AiTheme = AiThemesContent["themes"][number];

export const MAX_AI_THEMES = 8;
export const MAX_QUOTES = 3;

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const ids = (v: unknown, size: number) =>
  Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= size))] : [];

/** Run one AI request, giving up after the timeout. */
export async function ask(client: AiClient, system: string, prompt: string, schema: Record<string, unknown>, timeoutMs: number) {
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

const THEMES_SYSTEM = `You help an talent practitioner understand open comments from an anonymous team survey.
Group the comments into between 2 and ${MAX_AI_THEMES} themes. For each theme give:
- name: a short, plain-language name (2 to 5 words).
- summary: one or two calm, neutral sentences on what people said, written for a report shown to leaders. Do not guess who wrote anything.
- commentIds: the numbers of every comment that belongs to the theme. A comment can be in more than one theme.
- quoteIds: up to ${MAX_QUOTES} of those numbers whose comments show the theme best.
Comments may be in several languages. Group them by meaning, whatever the language, and write names and summaries in English. Never mention which language a comment is in.
Names were replaced with [name] before you received the comments. Never try to work out who anyone is.`;

/** AI-written themes for a list of comments. Quotes are the original comment text. */
export async function writeThemes(
  client: AiClient,
  comments: { question: string; text: string }[],
  /** Takes names out of a comment: a redactor() with the names to look for. */
  hide: (text: string) => string = redact,
  timeoutMs = AI_TIMEOUT_MS,
): Promise<AiTheme[]> {
  if (comments.length === 0) throw new AiError("There are no comments.");
  const prompt = comments.map((c, n) => `[${n + 1}] (${c.question}) ${hide(c.text)}`).join("\n");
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

const PLAN_SYSTEM = `You help an talent practitioner turn anonymous team survey results into a short action plan.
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

/** Plans reach leaders, who never see a theme count under 5, so the AI isn't given one to repeat. */
const sayCount = (count: number) => countFor(count, "shared") ?? "fewer than 5";

/** An AI-drafted plan, checked with the same rules as a practitioner's edits. */
export async function draftPlanWithAi(client: AiClient, input: PlanInput, timeoutMs = AI_TIMEOUT_MS): Promise<ActionPlanContent> {
  const fmt = (n: number | null) => (n === null ? "none" : n.toFixed(2));
  const lines = [
    `Assessment: ${input.name}`,
    `Scores by ${input.sectionLabel} (overall, all respondents):`,
    ...input.competencies.map((c) => `- ${c.name}: average ${fmt(c.mean)}, target ${fmt(c.target)}, gap ${fmt(c.gap)}`),
    input.themes.length ? "Comment themes (number of comments):" : "No comments were left.",
    ...input.themes.map((t) => `- ${t.name} (${sayCount(t.count)})${t.summary ? `: ${redact(t.summary)}` : ""}`),
  ];
  const answer = await ask(client, PLAN_SYSTEM, lines.join("\n"), PLAN_SCHEMA, timeoutMs);
  const items = isRecord(answer) && Array.isArray(answer.items) ? answer.items.slice(0, MAX_ITEMS) : [];
  const check = validatePlan({ items });
  if (!check.ok || check.plan.items.length === 0) throw new AiError("The AI answer had no usable plan.");
  return check.plan;
}

const CHANGE_PLAN_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          stage: { type: "string", enum: ["prepare", "launch", "sustain"] },
          title: { type: "string" },
          detail: { type: "string" },
        },
        required: ["stage", "title", "detail"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

const CHANGE_PLAN_SYSTEM = `You help an talent practitioner plan an organizational change.
Write 6 to 10 actions, grouped into three stages: "prepare" (before go-live), "launch" (around go-live) and "sustain" (after go-live).
Base them on the lowest readiness areas, what the comment themes say, the stakeholders with high influence and low support, and adoption measures that are behind target.
For each action give:
- stage: prepare, launch or sustain.
- title: a short action, starting with a verb.
- detail: two plain sentences: why (quote the figure, theme or stakeholder position) and a practical first step.
When an action is about one of the stakeholders listed, call them "Stakeholder 1", "Stakeholder 2" and so on, as listed.
Readiness scores are averages on a 1 to 5 scale. Stakeholders are described only by their position on purpose; do not guess who they are. Write calmly and plainly, for leaders. No HR jargon.`;

/**
 * What the AI is told about a change. Readiness figures come from getResults;
 * stakeholders appear only as "Stakeholder N" and their grid position, never their
 * name, role or notes.
 */
const ROLE_WORDS = new Set(["the", "and", "head", "director", "manager", "lead", "chief", "officer", "senior", "team", "group", "vice", "president"]);

export function changePlanPrompt(name: string, inputs: ChangePlanInputs): string {
  const fmt = (n: number | null) => (n === null ? "none" : n.toFixed(2));
  const r = inputs.readiness;
  const focus = inputs.stakeholders.filter(needsWinningOver);
  // Stakeholder names (and owners) are taken out of every free-text label, wherever they appear.
  // The part before a comma or bracket is taken as the name ("Priya Shah, Sales director").
  const names = [
    ...new Set(
      inputs.stakeholders
        .flatMap((s) => [s.name, s.actionOwner ?? ""])
        .flatMap((n) => (n.split(/[,(–—]| - /)[0] ?? "").toLowerCase().split(/[^\p{L}]+/u))
        .filter((w) => w.length >= 3 && !ROLE_WORDS.has(w)),
    ),
  ];
  const redact = redactor(names);
  const lines = [
    `Change: ${redact(name)}`,
    inputs.goLiveDate ? `Go-live date: ${inputs.goLiveDate}` : "No go-live date set yet.",
    r ? `Readiness by area (overall, all respondents, ${redact(r.round)} round):` : "No readiness round has 5 or more responses yet.",
    ...(r?.dimensions ?? []).map((d) => `- ${d.name}: average ${fmt(d.score)}, target ${fmt(d.target)}`),
    r?.themes.length ? "Comment themes (number of comments):" : "No comment themes.",
    ...(r?.themes ?? []).map((t) => `- ${redact(t.name)} (${sayCount(t.count)})`),
    focus.length ? "Stakeholders with high influence and low support:" : "No stakeholders with high influence and low support.",
    ...focus.map(
      (s, n) => `- Stakeholder ${n + 1}: ${influenceWord(s.influence).toLowerCase()} influence, ${supportWord(s.support).toLowerCase()}`,
    ),
    inputs.adoption.length ? "Adoption measures (latest value, target):" : "No adoption measures yet.",
    ...inputs.adoption.map((m) => `- ${redact(m.name)}: latest ${m.latest ?? "none"}, target ${m.target ?? "none"}${m.unit ? ` (${redact(m.unit)})` : ""}`),
  ];
  return lines.join("\n");
}

/** An AI-drafted change plan, checked with the same rules as a practitioner's edits. */
export async function draftChangePlanWithAi(client: AiClient, name: string, inputs: ChangePlanInputs, timeoutMs = AI_TIMEOUT_MS): Promise<ChangePlanContent> {
  const answer = await ask(client, CHANGE_PLAN_SYSTEM, changePlanPrompt(name, inputs), CHANGE_PLAN_SCHEMA, timeoutMs);
  const raw = isRecord(answer) && Array.isArray(answer.items) ? answer.items : [];
  // Drop actions with no usable stage or title rather than the whole answer.
  const items = raw
    .filter((i) => isRecord(i) && ["prepare", "launch", "sustain"].includes(String(i.stage)) && str(i.title, 200))
    .slice(0, MAX_CHANGE_ITEMS)
    // Actions about a stakeholder are marked, so the report can leave them out with the map.
    .map((i) => ({ ...(i as Record<string, unknown>), stakeholder: /\bstakeholder/i.test(`${i.title} ${i.detail ?? ""}`) }));
  const check = validateChangePlan({ items });
  if (!check.ok || check.plan.items.length === 0) throw new AiError("The AI answer had no usable plan.");
  return check.plan;
}

// --- Suggested development actions (V3) ----------------------------------

/**
 * Everything the AI is told about a development goal: the competency, the
 * levels and the job title. Never the person's name, email, notes, own view
 * or anything from surveys.
 */
export type SuggestInput = { competency: string; currentLevel: number; targetLevel: number; jobTitle: string | null };

export const MAX_SUGGESTIONS = 5;
const SUGGEST_KINDS = ["on_the_job", "with_others", "learning"] as const;

const SUGGEST_SYSTEM =
  "You suggest practical development actions for one goal in a person's development plan. " +
  "Write in plain, friendly English with no jargon, each action one sentence a person could start this month. " +
  "Mix the three kinds: on_the_job (learning by doing in their own work), with_others (mentoring, feedback, shadowing) and learning (courses, reading). " +
  `Give at most ${MAX_SUGGESTIONS} actions.`;

const SUGGEST_SCHEMA = {
  type: "object",
  properties: {
    actions: {
      type: "array",
      items: {
        type: "object",
        properties: { text: { type: "string" }, kind: { type: "string", enum: [...SUGGEST_KINDS] } },
        required: ["text", "kind"],
        additionalProperties: false,
      },
    },
  },
  required: ["actions"],
  additionalProperties: false,
};

export function suggestActionsPrompt(input: SuggestInput): string {
  const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);
  return [
    `Competency: ${clean(input.competency, 120)}`,
    `Level now: ${input.currentLevel} of 5. Level to aim for: ${input.targetLevel} of 5 (1 is just starting, 5 could teach others).`,
    input.jobTitle ? `Job title: ${clean(input.jobTitle, 120)}` : "No job title given.",
  ].join("\n");
}

/** AI-suggested actions, checked; throws if none are usable. */
export async function suggestActionsWithAi(client: AiClient, input: SuggestInput, timeoutMs = AI_TIMEOUT_MS) {
  const answer = await ask(client, SUGGEST_SYSTEM, suggestActionsPrompt(input), SUGGEST_SCHEMA, timeoutMs);
  const raw = isRecord(answer) && Array.isArray(answer.actions) ? answer.actions : [];
  const actions = raw
    .filter(isRecord)
    .map((a) => ({ text: str(a.text, 300), kind: String(a.kind) }))
    .filter((a): a is { text: string; kind: (typeof SUGGEST_KINDS)[number] } => a.text.length > 0 && (SUGGEST_KINDS as readonly string[]).includes(a.kind))
    .slice(0, MAX_SUGGESTIONS);
  if (!actions.length) throw new AiError("The AI answer had no usable actions.");
  return actions;
}

// --- Release 4: 360 summary and 9-box next steps ---------------------------------


export const MAX_SUMMARY_PARAGRAPHS = 4;

const SUMMARY_SYSTEM =
  "You write a short, plain-language summary of a person's 360 feedback report, for the person and the practitioner who will talk it through with them. " +
  "Use only the figures and theme names you are given. Be calm, specific and kind; no jargon, no judgement of the person's worth, no guesses about who said what. " +
  `Write ${MAX_SUMMARY_PARAGRAPHS} short paragraphs at most: strengths, gaps against target, where their own view differs from raters', and what the comment themes add. ` +
  "Ratings are on a 1 to 5 scale. Names were replaced with [name]; never try to work out who anyone is.";

const SUMMARY_SCHEMA = {
  type: "object",
  properties: { paragraphs: { type: "array", items: { type: "string" } } },
  required: ["paragraphs"],
  additionalProperties: false,
};

export function summaryPrompt(input: SummaryInput): string {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 120);
  const fmt = (n: number | null) => (n === null ? "none" : String(n));
  return [
    "Competencies (all raters' average / their own rating / target):",
    ...input.competencies.map((c) => `- ${clean(c.name)}: ${fmt(c.raters)} / ${fmt(c.self)} / ${fmt(c.target)}`),
    `Strengths: ${input.strengths.map(clean).join("; ") || "none"}`,
    `Biggest gaps against target: ${input.gaps.map(clean).join("; ") || "none"}`,
    `Own view differs: ${input.blindSpots.map((b) => `${clean(b.name)} (they rated ${b.direction})`).join("; ") || "none"}`,
    `Comment themes: ${input.themes.map((t) => `${clean(t.name)} (${t.count} comments)`).join("; ") || "none"}`,
  ].join("\n");
}

/** An AI-written summary, checked; throws if unusable. */
export async function summarize360WithAi(client: AiClient, input: SummaryInput, timeoutMs = AI_TIMEOUT_MS): Promise<string[]> {
  const answer = await ask(client, SUMMARY_SYSTEM, summaryPrompt(input), SUMMARY_SCHEMA, timeoutMs);
  const raw = isRecord(answer) && Array.isArray(answer.paragraphs) ? answer.paragraphs : [];
  const paragraphs = raw.map((p) => str(p, 800)).filter(Boolean).slice(0, MAX_SUMMARY_PARAGRAPHS);
  if (!paragraphs.length) throw new AiError("The AI answer had no summary.");
  return paragraphs;
}

const NEXT_STEP_SYSTEM =
  "A people team agreed a next step for someone after a talent review. Suggest practical development actions that carry the step out. " +
  "Write in plain, friendly English with no jargon, each action one sentence that could start this month. " +
  "Mix the three kinds: on_the_job (learning by doing in their own work), with_others (mentoring, feedback, shadowing) and learning (courses, reading). " +
  `Give at most ${MAX_SUGGESTIONS} actions. You are told nothing about the person, and should not guess.`;

/** The next step is the only thing sent: fixed Talentz wording, with nothing about the person. */
export function nextStepPrompt(step: string): string {
  return `Next step: ${step.replace(/\s+/g, " ").trim().slice(0, 300)}`;
}

export async function suggestForNextStepWithAi(client: AiClient, step: string, timeoutMs = AI_TIMEOUT_MS) {
  const answer = await ask(client, NEXT_STEP_SYSTEM, nextStepPrompt(step), SUGGEST_SCHEMA, timeoutMs);
  const raw = isRecord(answer) && Array.isArray(answer.actions) ? answer.actions : [];
  const actions = raw
    .filter(isRecord)
    .map((a) => ({ text: str(a.text, 300), kind: String(a.kind) }))
    .filter((a): a is { text: string; kind: (typeof SUGGEST_KINDS)[number] } => a.text.length > 0 && (SUGGEST_KINDS as readonly string[]).includes(a.kind))
    .slice(0, MAX_SUGGESTIONS);
  if (!actions.length) throw new AiError("The AI answer had no usable actions.");
  return actions;
}

// --- Release 5: impact "What moved" summary ---------------------------------------

export const MAX_IMPACT_PARAGRAPHS = 3;

const IMPACT_SYSTEM =
  "You write a short, plain-language summary of what changed in an organization over time, for a people team to share with its leaders. " +
  "Use only the sentences you are given: don't add figures, causes, names or advice. Lead with the biggest change. Be calm and specific, with no jargon. " +
  `Write ${MAX_IMPACT_PARAGRAPHS} short paragraphs at most. Survey scores are averages on a 1 to 5 scale. Some words were replaced with [name]; never try to work out what they were.`;

/** The impact sentences are the only thing sent: figures already on the dashboard, with titles redacted. */
export function impactSummaryPrompt(lines: string[]): string {
  return ["What moved:", ...lines.map((l) => `- ${l.replace(/\s+/g, " ").trim().slice(0, 300)}`)].join("\n");
}

/** An AI-written impact summary, checked; throws if unusable. */
export async function summarizeImpactWithAi(client: AiClient, lines: string[], timeoutMs = AI_TIMEOUT_MS): Promise<string[]> {
  const answer = await ask(client, IMPACT_SYSTEM, impactSummaryPrompt(lines), SUMMARY_SCHEMA, timeoutMs);
  const raw = isRecord(answer) && Array.isArray(answer.paragraphs) ? answer.paragraphs : [];
  const paragraphs = raw.map((p) => str(p, 800)).filter(Boolean).slice(0, MAX_IMPACT_PARAGRAPHS);
  if (!paragraphs.length) throw new AiError("The AI answer had no summary.");
  return paragraphs;
}
