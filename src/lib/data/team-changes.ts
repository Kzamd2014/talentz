/**
 * Changes as a manager sees them: read-only apart from the status of their
 * own actions, and only changes with a
 * finished readiness round in which one of their teams can be shown.
 *
 * - Readiness per team comes only from the team figures in team-results.ts
 *   (teamSnapshot), so the same floor and subtraction rules hold: finished
 *   rounds only, and a step between rounds only when the team shows in both.
 * - Adoption measures are the change's own figures, as the practitioner
 *   entered them.
 * - Change plan actions: only those whose owner names this manager (their
 *   name or email), and never an action about stakeholders or one that
 *   mentions anyone on the stakeholder map, even by first or last name or
 *   code. Owners and the map itself never leave the server. The manager may
 *   set the status of these actions and of no others.
 * - The change's description is left out: practitioners write it freely and
 *   it may name people.
 *
 * No response counts, comments, groups, invites or stakeholder data.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, type ChangePlanStage, change, stakeholder, user } from "@/db/schema";
import { type ChangeRow, compareScores } from "@/lib/scoring/score";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { plainDay } from "@/lib/tasks/file";
import { sealText } from "@/lib/ai/crypto";
import { listMeasures } from "./adoption";
import { getSavedChangePlan } from "./change-plan";
import { reportPlan } from "./change-report";
import { setActionStatus } from "./plan-actions";
import { managerTeams, type Snapshot, teamSnapshot } from "./team-results";

export type TeamRound =
  | { id: string; label: string; state: "ready"; overall: number | null }
  | { id: string; label: string; state: "not-enough" };
export type TeamStep = { from: string; to: string; state: "ready"; overall: ChangeRow; rows: ChangeRow[] } | { from: string; to: string; state: "withheld" };
export type TeamReadiness = { teamId: string; name: string; rounds: TeamRound[]; steps: TeamStep[] };
export type ManagerMeasure = { name: string; unit: string | null; target: number | null; values: { date: string; value: number }[] };
export type ManagerAction = { id: string; stage: ChangePlanStage; title: string; detail?: string; due?: string; status: ActionStatus; doneOn: string | null };

export type TeamChangeView = {
  name: string;
  startDate: string;
  goLiveDate: string | null;
  teams: TeamReadiness[];
  adoption: ManagerMeasure[];
  actions: ManagerAction[];
};

type Rounds = { id: string; label: string; snapshot: Snapshot | null }[];

async function changeRounds(db: Db, orgId: string, changeId: string): Promise<Rounds> {
  const list = await db
    .select({
      id: assessment.id,
      name: assessment.name,
      label: assessment.roundLabel,
      status: assessment.status,
      closeAt: assessment.closeAt,
    })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.changeId, changeId)))
    .orderBy(asc(assessment.createdAt), asc(assessment.name));
  const rounds: Rounds = [];
  const now = new Date();
  for (const a of list) {
    // Finished rounds only: an open round shows nothing to managers.
    const finished = a.status === "closed" || (a.status === "open" && a.closeAt !== null && a.closeAt <= now);
    if (!finished) continue;
    rounds.push({ id: a.id, label: a.label ?? a.name, snapshot: await teamSnapshot(db, orgId, a.id) });
  }
  return rounds;
}

const covers = (rounds: Rounds, teamIds: string[]) => rounds.some((r) => r.snapshot && teamIds.some((id) => r.snapshot!.teams[id]));

/** Changes with a finished round that shows one of the manager's teams, newest first. Names and dates only. */
export async function listTeamChanges(db: Db, orgId: string, userId: string) {
  const teams = await managerTeams(db, orgId, userId);
  if (!teams.length) return [];
  const changes = await db
    .select({ id: change.id, name: change.name, startDate: change.startDate, goLiveDate: change.goLiveDate })
    .from(change)
    .where(eq(change.orgId, orgId))
    .orderBy(asc(change.createdAt));
  const listed = [];
  for (const c of changes) {
    if (covers(await changeRounds(db, orgId, c.id), teams.map((t) => t.id))) listed.push(c);
  }
  return listed.reverse();
}

const norm = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

/** Does this action's owner name the manager? Owners may list several people ("Sam Lee and Ana Ruiz"). */
export function ownedBy(owner: string | undefined, name: string, email: string) {
  const mine = new Set([norm(name), norm(email)].filter((n) => n.length >= 3));
  return (owner ?? "")
    .split(/,|\/|&|\band\b/i)
    .map(norm)
    .some((part) => mine.has(part));
}

/** For spotting names: accents don't count. Not for ownedBy, where José and Jose may be two people. */
const plain = (text: string) => norm(text.normalize("NFD").replace(/\p{M}/gu, ""));

/** Words in a role ("Head of the region") that name nobody. */
const SMALL_WORDS = new Set(["the", "and", "for"]);

/** Does this text mention anyone on the map: a whole word of their name (3+ letters) or their code? */
export function mentionsStakeholder(text: string, map: { name: string; code: string }[]) {
  const words = new Set(plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const lower = plain(text);
  return map.some(
    (s) =>
      lower.includes(plain(s.code)) ||
      lower.includes(plain(s.name)) ||
      plain(s.name)
        .split(/[^\p{L}\p{N}]+/u)
        .some((part) => part.length >= 3 && !SMALL_WORDS.has(part) && words.has(part)),
  );
}

/**
 * Ids in a drafted plan count up through all its actions, so gaps between a
 * manager's own would tell how many hidden ones, such as about stakeholders,
 * sit between them. Managers get a sealed id instead.
 */
const sealId = (changeId: string, actionId: string) => sealText(`plan-action:${changeId}:${actionId}`);

/** The manager's own actions, with ids sealed for the browser. */
const managerActions = async (db: Db, orgId: string, userId: string, changeId: string): Promise<ManagerAction[]> =>
  (await ownActions(db, orgId, userId, changeId)).map((a) => ({ ...a, id: sealId(changeId, a.id) }));

/** The manager's own actions in a change's saved plan, with their stored ids. Callers check first that the manager can see the change. */
async function ownActions(db: Db, orgId: string, userId: string, changeId: string): Promise<ManagerAction[]> {
  const [plan, map, [me]] = await Promise.all([
    getSavedChangePlan(db, orgId, changeId),
    db.select({ name: stakeholder.name, code: stakeholder.code }).from(stakeholder).where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, changeId))),
    db.select({ name: user.name, email: user.email }).from(user).where(and(eq(user.id, userId), eq(user.organizationId, orgId))),
  ]);
  if (!plan || !me) return [];
  return reportPlan(plan, false, map.map((s) => s.name))
    .content.items.filter((i) => !i.stakeholder && ownedBy(i.owner, me.name, me.email))
    .filter((i) => !mentionsStakeholder([i.title, i.detail, i.due].filter(Boolean).join(" "), map))
    .map((i) => ({
      id: i.id!,
      stage: i.stage,
      title: i.title,
      ...(i.detail ? { detail: i.detail } : {}),
      ...(i.due ? { due: i.due } : {}),
      status: plan.progress[i.id!]?.status ?? "not_started",
      doneOn: plan.progress[i.id!]?.doneOn ?? null,
    }));
}

/** The manager's open actions across the changes they can see (from listTeamChanges), soonest due first. */
export async function openManagerActions(db: Db, orgId: string, userId: string, changes: { id: string; name: string }[]) {
  const lists = await Promise.all(changes.map(async (c) => (await managerActions(db, orgId, userId, c.id)).map((a) => ({ ...a, change: { id: c.id, name: c.name } }))));
  const day = (a: ManagerAction) => plainDay(a.due) ?? "9999";
  return lists
    .flat()
    .filter((a) => a.status !== "done")
    .sort((a, b) => day(a).localeCompare(day(b)));
}

/** Set the status of one of the manager's own actions, by its sealed id. False for any action getTeamChange wouldn't show them. */
export async function setManagerActionStatus(db: Db, orgId: string, userId: string, changeId: string, sealedId: string, status: ActionStatus): Promise<boolean> {
  if (!(await getTeamChange(db, orgId, userId, changeId))) return false;
  const action = (await ownActions(db, orgId, userId, changeId)).find((a) => sealId(changeId, a.id) === sealedId);
  return action ? setActionStatus(db, orgId, "change-plan", changeId, action.id, status) : false;
}

/** One change for a manager, or null when it isn't the organization's or covers none of their teams. */
export async function getTeamChange(db: Db, orgId: string, userId: string, changeId: string): Promise<TeamChangeView | null> {
  const [found] = await db
    .select({ name: change.name, startDate: change.startDate, goLiveDate: change.goLiveDate })
    .from(change)
    .where(and(eq(change.orgId, orgId), eq(change.id, changeId)));
  if (!found) return null;
  const teams = await managerTeams(db, orgId, userId);
  const rounds = await changeRounds(db, orgId, changeId);
  if (!covers(rounds, teams.map((t) => t.id))) return null;

  const readiness: TeamReadiness[] = teams.map((t) => {
    const figures = rounds.map((r) => r.snapshot?.teams[t.id] ?? null);
    const teamRounds: TeamRound[] = rounds.map((r, n) => {
      const f = figures[n];
      return f
        ? { id: r.id, label: r.label, state: "ready", overall: f.scores.overall.mean }
        : { id: r.id, label: r.label, state: "not-enough" };
    });
    const steps: TeamStep[] = [];
    for (let n = 1; n < rounds.length; n++) {
      const before = figures[n - 1];
      const after = figures[n];
      const ends = { from: rounds[n - 1].id, to: rounds[n].id };
      steps.push(before && after ? { ...ends, state: "ready", ...compareScores(before.scores, after.scores) } : { ...ends, state: "withheld" });
    }
    return { teamId: t.id, name: t.name, rounds: teamRounds, steps };
  });

  const [measures, actions] = await Promise.all([listMeasures(db, orgId, changeId), managerActions(db, orgId, userId, changeId)]);

  return {
    ...found,
    teams: readiness,
    adoption: (measures ?? []).map((m) => ({ name: m.name, unit: m.unit, target: m.target, values: m.values.map((v) => ({ date: v.recordedOn, value: v.value })) })),
    actions,
  };
}
