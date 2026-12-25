/**
 * The change report for leaders: readiness over time, adoption against
 * targets, who is affected, the saved change plan and, only when the practitioner turns it on,
 * the stakeholder grid.
 *
 * Readiness figures come only from getResults (through getReadinessOverTime
 * and readinessView), so the 5-response floor holds. The report shows overall
 * figures only: no group breakdowns, no comments. The stakeholder map is left
 * out here, on the server, unless change.report_shows_map is on; even then
 * only names and grid positions go in, never notes, groups or actions, so the
 * map can't be lined up against survey groups. "Who is affected" is what the
 * practitioner typed about each group; its notes on today and after stay out.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { type ChangePlanContent, change } from "@/db/schema";
import { biggestParts, overallSize } from "@/lib/affected/validate";
import { needsWinningOver } from "@/lib/changes/plan";
import { detailForLeaders } from "@/lib/plan/leaders";
import type { PlanProgress } from "@/lib/plan/progress";
import { type Dimension, readinessView } from "@/lib/readiness/view";
import { listMeasures } from "./adoption";
import { listImpacts } from "./change-impacts";
import { getSavedChangePlan } from "./change-plan";
import { getChange } from "./changes";
import { getReadinessOverTime, type Round, type Step } from "./readiness";
import { getResults } from "./results";
import { listStakeholders } from "./stakeholders";

export type ReportMeasure = { name: string; unit: string | null; target: number | null; values: { date: string; value: number }[] };
/** One group the change affects: about how many people, how much overall (1 to 3) and what changes most. */
export type ReportAffected = { group: string; people: number | null; size: number; most: string[] };
export type ReportStakeholder = { name: string; influence: number; support: number; focus: boolean };

export type ChangeReport = {
  name: string;
  description: string | null;
  startDate: string;
  goLiveDate: string | null;
  showsMap: boolean;
  rounds: Round[];
  steps: Step[];
  /** Readiness by area in the latest round that passed the floor. */
  latest: { id: string; round: string; responses: number; overall: number | null; dimensions: Dimension[] } | null;
  /** Readiness rounds, for marking on the adoption charts. */
  markers: { date: string; label: string }[];
  /** Most affected first. Typed by the practitioner, never from answers. */
  affected: ReportAffected[];
  /** Groups left out with the map because they name someone on it. */
  affectedLeftOut: number;
  adoption: ReportMeasure[];
  /** The saved plan. Actions about stakeholders are in it only when the map is, and even then without details or owners. */
  plan: { content: ChangePlanContent; progress: PlanProgress; updatedAt: Date; leftOut: number } | null;
  /** Null unless the practitioner chose to include the map. */
  stakeholders: ReportStakeholder[] | null;
};

/** The report for one change, or null when the change isn't the organization's. */
export async function getChangeReport(db: Db, orgId: string, changeId: string): Promise<ChangeReport | null> {
  const found = await getChange(db, orgId, changeId);
  if (!found) return null;
  const [overTime, measures, plan, map, recorded] = await Promise.all([
    getReadinessOverTime(db, orgId, changeId),
    listMeasures(db, orgId, changeId),
    getSavedChangePlan(db, orgId, changeId),
    listStakeholders(db, orgId, changeId),
    listImpacts(db, orgId, changeId),
  ]);

  let latest: ChangeReport["latest"] = null;
  const lastReady = overTime.rounds.findLast((r) => r.state === "ready");
  if (lastReady) {
    const results = await getResults(db, orgId, lastReady.id);
    if (results.state === "ready") {
      const view = readinessView(results);
      latest = { id: lastReady.id, round: lastReady.label ?? lastReady.name, responses: view.responses, overall: view.overall, dimensions: view.dimensions };
    }
  }

  // Checked here, not in the page, so the map can't reach a report by accident.
  const stakeholders = found.reportShowsMap
    ? (map ?? []).map((s) => ({ name: s.name, influence: s.influence, support: s.support, focus: needsWinningOver(s) }))
    : null;

  // A group such as "Morgan's team" would name someone on the map, so it follows
  // the map setting, like actions do. In pseudonymous mode the map holds codes,
  // so nothing matches: leaving a typed name out would confirm it is on the map.
  const impacts = recorded?.impacts ?? [];
  const namesSomeone = mentionsAny((map ?? []).map((s) => s.name));
  const groups = found.reportShowsMap ? impacts : impacts.filter((i) => !namesSomeone(i.group));

  return {
    name: found.name,
    description: found.description,
    startDate: found.startDate,
    goLiveDate: found.goLiveDate,
    showsMap: found.reportShowsMap,
    rounds: overTime.rounds,
    steps: overTime.steps,
    latest,
    markers: found.assessments.map((a) => ({ date: a.createdAt.toISOString().slice(0, 10), label: a.roundLabel ?? a.name })),
    affectedLeftOut: impacts.length - groups.length,
    affected: groups.map((i) => ({ group: i.group, people: i.people, size: overallSize(i.sizes), most: biggestParts(i.sizes) })),
    adoption: (measures ?? []).map((m) => ({ name: m.name, unit: m.unit, target: m.target, values: m.values.map((v) => ({ date: v.recordedOn, value: v.value })) })),
    plan: plan ? reportPlan(plan, found.reportShowsMap, (map ?? []).map((s) => s.name)) : null,
    stakeholders,
  };
}

/** Whether a text has any of these names in it, in any case. */
function mentionsAny(names: string[]) {
  const lower = names.map((n) => n.trim().toLowerCase()).filter((n) => n.length >= 3);
  return (text: string) => lower.some((n) => text.toLowerCase().includes(n));
}

/**
 * The plan as leaders see it: actions about people on the map follow the map
 * setting, and never carry the private action, its owner or its status. With the map off,
 * an action that mentions anyone on the map by name is left out too, in case
 * it was typed by hand or saved before actions were marked. Comment counts
 * under 5 are taken out of drafted details.
 */
export function reportPlan(plan: { content: ChangePlanContent; progress?: PlanProgress; updatedAt: Date }, showsMap: boolean, names: string[]) {
  const namesSomeone = mentionsAny(names);
  const mentions = (i: ChangePlanContent["items"][number]) => namesSomeone([i.title, i.detail, i.owner, i.due].filter(Boolean).join(" "));
  const items = plan.content.items.flatMap((i) => {
    if (!i.stakeholder) return showsMap || !mentions(i) ? [{ ...i, ...(i.detail ? { detail: detailForLeaders(i.detail) } : {}) }] : [];
    return showsMap ? [{ stage: i.stage, title: i.title, ...(i.due ? { due: i.due } : {}) }] : [];
  });
  const progress = Object.fromEntries(items.flatMap((i) => ("id" in i && i.id && plan.progress?.[i.id] ? [[i.id, plan.progress[i.id]]] : [])));
  return { content: { items }, progress, updatedAt: plan.updatedAt, leftOut: plan.content.items.length - items.length };
}

/** Turn the stakeholder map in the report on or off. False when the change isn't the organization's. */
export async function setReportShowsMap(db: Db, orgId: string, changeId: string, on: boolean): Promise<boolean> {
  const rows = await db
    .update(change)
    .set({ reportShowsMap: on })
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)))
    .returning({ id: change.id });
  return rows.length > 0;
}
