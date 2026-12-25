/**
 * Action plans without AI: a draft built from the largest gaps and the
 * biggest comment themes, using suggestion text that ships with the
 * templates. Pure functions, shared by the server and tests.
 */
import type { ActionPlanContent } from "@/db/schema";
import { actionId } from "@/lib/plan/progress";
import type { CompetencyScore } from "@/lib/scoring/score";
import { OTHER, type Theme } from "@/lib/themes/keywords";

export type PlanItem = ActionPlanContent["items"][number];

export const MAX_ITEMS = 20;
export const LIMITS = { title: 200, detail: 1000, owner: 100, due: 60 } as const;

const GAP_ITEMS = 3;
const THEME_ITEMS = 2;

const fmt = (n: number) => n.toFixed(2);

/**
 * Up to 3 priorities from the competencies furthest below target (or, with
 * no targets, the lowest scores below 4), then up to 2 from the biggest
 * comment themes. Same scores and themes always give the same draft.
 */
export function draftPlan(
  competencies: CompetencyScore[],
  themes: Theme[],
  suggestions: Map<string, string[]>,
): ActionPlanContent {
  const items: PlanItem[] = [];
  const scored = competencies.filter((c) => c.mean !== null);
  const withTargets = scored.filter((c) => c.gap !== null && c.gap > 0);
  const focus = withTargets.length
    ? [...withTargets].sort((a, b) => b.gap! - a.gap! || a.name.localeCompare(b.name))
    : [...scored].filter((c) => c.mean! < 4).sort((a, b) => a.mean! - b.mean! || a.name.localeCompare(b.name));

  for (const c of focus.slice(0, GAP_ITEMS)) {
    const why =
      c.gap !== null && c.gap > 0
        ? `Scored ${fmt(c.mean!)} against a target of ${fmt(c.target!)} (gap ${fmt(c.gap)}).`
        : `Scored ${fmt(c.mean!)} out of 5.`;
    const ideas = suggestions.get(c.name) ?? [];
    const detail = ideas.length
      ? `${why} Ideas: ${ideas.join(" ")}`
      : `${why} Talk with the team about what is behind this score and agree one change to try.`;
    items.push({ title: `Improve ${c.name.toLowerCase()}`, detail });
  }

  for (const t of themes.filter((t) => t.name !== OTHER).slice(0, THEME_ITEMS)) {
    items.push({
      title: `Follow up on comments about ${t.name.toLowerCase()}`,
      detail: `${t.count} ${t.count === 1 ? "comment mentions" : "comments mention"} this. Share what you heard with the team and agree what to change.`,
    });
  }
  return { items };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export type PlanCheck = { ok: true; plan: ActionPlanContent } | { ok: false; error: string };

/** Check an edited plan from the browser. Anything unexpected is dropped. */
export function validatePlan(input: unknown): PlanCheck {
  const raw = isRecord(input) && Array.isArray(input.items) ? input.items : null;
  if (!raw) return { ok: false, error: "The plan couldn't be read. Please reload and try again." };
  if (raw.length > MAX_ITEMS) return { ok: false, error: `A plan can have at most ${MAX_ITEMS} priorities.` };
  const items: PlanItem[] = [];
  const seen = new Set<string>();
  for (const [n, r] of raw.entries()) {
    if (!isRecord(r)) return { ok: false, error: "The plan couldn't be read. Please reload and try again." };
    const title = text(r.title, LIMITS.title);
    if (!title) return { ok: false, error: `Priority ${n + 1} needs a title.` };
    const id = actionId(r.id, seen);
    const item: PlanItem = { ...(id ? { id } : {}), title };
    const detail = text(r.detail, LIMITS.detail);
    const owner = text(r.owner, LIMITS.owner);
    const due = text(r.due, LIMITS.due);
    if (detail) item.detail = detail;
    if (owner) item.owner = owner;
    if (due) item.due = due;
    items.push(item);
  }
  return { ok: true, plan: { items } };
}
