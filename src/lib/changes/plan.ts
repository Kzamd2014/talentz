/**
 * Change plans without AI: actions by stage (prepare, launch, sustain),
 * drafted from a change's lowest readiness areas, its comment themes, the
 * stakeholders with high influence and low support, clear gaps in the sponsor
 * and risk checks, and adoption measures behind target. Pure functions, shared by the server and tests.
 */
import type { ChangePlanContent, ChangePlanStage } from "@/db/schema";
import { addDays } from "@/lib/dev-plans/check-ins";
import { actionId } from "@/lib/plan/progress";
import type { Gap } from "@/lib/checks/result";
import { influenceWord, supportWord } from "@/lib/stakeholders/validate";

export type ChangePlanItem = ChangePlanContent["items"][number];

export const STAGES: ChangePlanStage[] = ["prepare", "launch", "sustain"];
export const STAGE_WORDS: Record<ChangePlanStage, string> = { prepare: "Prepare", launch: "Launch", sustain: "Sustain" };
export const MAX_CHANGE_ITEMS = 30;
export const CHANGE_PLAN_LIMITS = { title: 200, detail: 1000, owner: 100, due: 60 } as const;

const READINESS_ITEMS = 3;
const THEME_ITEMS = 2;
const STAKEHOLDER_ITEMS = 3;
const CHECK_ITEMS = 3;
const OTHER_THEME = "Other comments";

export type ChangePlanInputs = {
  goLiveDate: string | null;
  /** From the latest readiness round that passed the floor, through getResults. Null when none has. */
  readiness: {
    round: string;
    dimensions: { name: string; score: number | null; target: number | null }[];
    themes: { name: string; count: number }[];
  } | null;
  /** Template suggestions by area name. */
  suggestions: Map<string, string[]>;
  stakeholders: { name: string; group: string | null; influence: number; support: number; action: string | null; actionOwner: string | null }[];
  adoption: { name: string; unit: string | null; target: number | null; latest: number | null }[];
  /** Gaps in the sponsor and risk checks, clearest first. */
  checks?: Gap[];
};

/** High influence and not yet on side. */
export const needsWinningOver = (s: { influence: number; support: number }) => s.influence >= 4 && s.support <= 2;

const fmt = (n: number) => n.toFixed(2);
const num = (n: number, unit: string | null) => {
  const v = n.toLocaleString("en", { maximumFractionDigits: 2 });
  return unit === "%" ? `${v}%` : unit ? `${v} ${unit}` : v;
};

/** Actions in stage order, otherwise as they were. */
export const byStage = <T extends { stage: ChangePlanStage }>(items: T[]): T[] => [...items].sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));

/** Same inputs always give the same draft. */
export function draftChangePlan(inputs: ChangePlanInputs): ChangePlanContent {
  const items: ChangePlanItem[] = [];

  // Prepare: the lowest readiness areas, then the people to win over.
  const scored = (inputs.readiness?.dimensions ?? []).filter((d) => d.score !== null);
  const below = scored.filter((d) => (d.target !== null ? d.score! < d.target : d.score! < 4));
  for (const d of below.sort((a, b) => a.score! - b.score! || a.name.localeCompare(b.name)).slice(0, READINESS_ITEMS)) {
    const why = d.target !== null
      ? `${d.name} scored ${fmt(d.score!)} against a target of ${fmt(d.target)} in the ${inputs.readiness!.round} round.`
      : `${d.name} scored ${fmt(d.score!)} out of 5 in the ${inputs.readiness!.round} round.`;
    const ideas = inputs.suggestions.get(d.name) ?? [];
    items.push({
      stage: "prepare",
      title: `Strengthen ${d.name.toLowerCase()}`,
      detail: ideas.length ? `${why} Ideas: ${ideas.join(" ")}` : `${why} Ask the team what would help most and agree one step to take before go-live.`,
    });
  }
  const toWin = inputs.stakeholders
    .filter(needsWinningOver)
    .sort((a, b) => b.influence - a.influence || a.support - b.support || a.name.localeCompare(b.name))
    .slice(0, STAKEHOLDER_ITEMS);
  for (const s of toWin) {
    const where = `${influenceWord(s.influence)} influence, currently ${supportWord(s.support).toLowerCase()}.`;
    items.push({
      stage: "prepare",
      title: `Win support from ${s.name}`,
      detail: s.action ? `${where} Planned: ${s.action}` : `${where} Meet one to one to hear their concerns and agree what would help.`,
      ...(s.actionOwner ? { owner: s.actionOwner } : {}),
      stakeholder: true,
    });
  }

  // The clear gaps in the sponsor and risk checks, at the stage each belongs to.
  items.push(...(inputs.checks ?? []).filter((g) => g.weight === 2).slice(0, CHECK_ITEMS).map((g) => g.action));

  // Launch: answer what people said, and check readiness before go-live.
  for (const t of (inputs.readiness?.themes ?? []).filter((t) => t.name !== OTHER_THEME).slice(0, THEME_ITEMS)) {
    items.push({
      stage: "launch",
      title: `Respond to comments about ${t.name.toLowerCase()}`,
      detail: `${t.count} ${t.count === 1 ? "comment mentions" : "comments mention"} this. Share what you heard and what will change as a result.`,
    });
  }
  items.push({
    stage: "launch",
    title: "Brief managers before their teams",
    detail: "Give managers the reasons for the change, the timeline and answers to likely questions a week before teams hear about it.",
    ...(inputs.goLiveDate ? { due: addDays(inputs.goLiveDate, -1) } : {}),
  });

  // Sustain: lift measures behind target, and measure again.
  for (const m of inputs.adoption) {
    if (m.target === null || m.latest === null || m.latest >= m.target) continue;
    items.push({
      stage: "sustain",
      title: `Lift ${m.name.toLowerCase()}`,
      detail: `Latest figure is ${num(m.latest, m.unit)} against a target of ${num(m.target, m.unit)}. Find out what is holding back the teams furthest behind.`,
    });
  }
  items.push({
    stage: "sustain",
    title: "Run a readiness round after go-live",
    detail: "Rerun the readiness check about six weeks after go-live to see what moved and what still needs support.",
  });
  return { items: byStage(items) };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export type ChangePlanCheck = { ok: true; plan: ChangePlanContent } | { ok: false; error: string };

/** Check an edited plan from the browser or an AI answer. Items are kept in stage order; anything unexpected is dropped. */
export function validateChangePlan(input: unknown): ChangePlanCheck {
  const raw = isRecord(input) && Array.isArray(input.items) ? input.items : null;
  if (!raw) return { ok: false, error: "The plan couldn't be read. Please reload and try again." };
  if (raw.length > MAX_CHANGE_ITEMS) return { ok: false, error: `A plan can have at most ${MAX_CHANGE_ITEMS} actions.` };
  const items: ChangePlanItem[] = [];
  const seen = new Set<string>();
  // Actions are numbered within their stage, as the page shows them.
  const perStage: Record<string, number> = {};
  for (const [n, r] of raw.entries()) {
    if (!isRecord(r)) return { ok: false, error: "The plan couldn't be read. Please reload and try again." };
    const stage = STAGES.find((s) => s === r.stage);
    if (!stage) return { ok: false, error: `Action ${n + 1} needs a stage.` };
    const title = text(r.title, CHANGE_PLAN_LIMITS.title);
    perStage[stage] = (perStage[stage] ?? 0) + 1;
    if (!title) return { ok: false, error: `${STAGE_WORDS[stage]} action ${perStage[stage]} needs a title.` };
    const id = actionId(r.id, seen);
    const item: ChangePlanItem = { ...(id ? { id } : {}), stage, title };
    const detail = text(r.detail, CHANGE_PLAN_LIMITS.detail);
    const owner = text(r.owner, CHANGE_PLAN_LIMITS.owner);
    const due = text(r.due, CHANGE_PLAN_LIMITS.due);
    if (detail) item.detail = detail;
    if (owner) item.owner = owner;
    if (due) item.due = due;
    if (r.stakeholder === true) item.stakeholder = true;
    items.push(item);
  }
  return { ok: true, plan: { items: byStage(items) } };
}
