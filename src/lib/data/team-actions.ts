/**
 * The one action a manager agrees with a team after talking through a
 * survey's results. A manager can only save one for a team whose talk guide
 * they can open, so an action never hints at a team that is held back.
 * Practitioners see it on their Actions page, and so does anyone who manages
 * the team, now or later. Whoever can read it can remove it, because someone
 * may have typed a name. The text is kept until then, or until the survey or
 * team is deleted.
 */
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, managerTeam, team, teamAction } from "@/db/schema";
import { cleanDate } from "@/lib/changes/validate";
import { isoDay } from "@/lib/dev-plans/check-ins";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { getTalkGuide } from "./talk-guide";

export const TEAM_ACTION_TITLE = 200;

export type TeamActionRow = { id: string; title: string; dueOn: string | null; status: ActionStatus; doneOn: string | null; team: { id: string; name: string }; survey: { id: string; name: string } };
export type TeamActionErrors = { title?: string; dueOn?: string };

const fields = {
  id: teamAction.id,
  title: teamAction.title,
  dueOn: teamAction.dueOn,
  status: teamAction.status,
  doneOn: teamAction.doneOn,
  team: { id: team.id, name: team.name },
  survey: { id: assessment.id, name: assessment.name },
};

/** Check what a manager typed. Never trusts the shape of the input. */
export function validateTeamAction(input: { title: unknown; dueOn: unknown }): { ok: true; title: string; dueOn: string | null } | { ok: false; fieldErrors: TeamActionErrors } {
  const title = typeof input.title === "string" ? input.title.trim().replace(/\s+/g, " ") : "";
  const typed = typeof input.dueOn === "string" ? input.dueOn.trim() : "";
  const dueOn = typed ? cleanDate(typed) : null;
  const fieldErrors: TeamActionErrors = {};
  if (!title) fieldErrors.title = "Write what your team agreed to do.";
  else if (title.length > TEAM_ACTION_TITLE) fieldErrors.title = `Keep this to ${TEAM_ACTION_TITLE} characters.`;
  if (typed && !dueOn) fieldErrors.dueOn = "Enter a date, or leave this empty.";
  return Object.keys(fieldErrors).length ? { ok: false, fieldErrors } : { ok: true, title, dueOn };
}

/** The action saved for one of the manager's own teams, or null. */
export async function getTeamAction(db: Db, orgId: string, userId: string, assessmentId: string, teamId: string): Promise<TeamActionRow | null> {
  const rows = await managerRows(db, orgId, userId, and(eq(teamAction.assessmentId, assessmentId), eq(teamAction.teamId, teamId)));
  return rows[0] ?? null;
}

/** The manager's open agreed actions, soonest due first. */
export const openTeamActions = (db: Db, orgId: string, userId: string): Promise<TeamActionRow[]> => managerRows(db, orgId, userId, ne(teamAction.status, "done"));

/** Always joined to the manager's teams, so a manager who leaves a team loses its action. */
function managerRows(db: Db, orgId: string, userId: string, where: ReturnType<typeof and>): Promise<TeamActionRow[]> {
  return db
    .select(fields)
    .from(teamAction)
    .innerJoin(team, and(eq(team.id, teamAction.teamId), eq(team.orgId, orgId)))
    .innerJoin(managerTeam, and(eq(managerTeam.teamId, team.id), eq(managerTeam.userId, userId)))
    .innerJoin(assessment, and(eq(assessment.id, teamAction.assessmentId), eq(assessment.orgId, orgId)))
    .where(where)
    .orderBy(sql`${teamAction.dueOn} asc nulls last`, asc(teamAction.createdAt));
}

/** Save or change the action for a team. False unless the manager can open the team's talk guide. */
export async function saveTeamAction(db: Db, orgId: string, userId: string, assessmentId: string, teamId: string, action: { title: string; dueOn: string | null }): Promise<boolean> {
  if (!(await getTalkGuide(db, orgId, userId, assessmentId, teamId))) return false;
  await db
    .insert(teamAction)
    .values({ assessmentId, teamId, ...action })
    .onConflictDoUpdate({ target: [teamAction.assessmentId, teamAction.teamId], set: { ...action, updatedAt: new Date() } });
  return true;
}

/** A manager removes an action of a team they manage. Works while the survey is reopened, when the guide can't be opened. */
export async function removeTeamAction(db: Db, orgId: string, userId: string, id: string): Promise<boolean> {
  if (!(await managerRows(db, orgId, userId, eq(teamAction.id, id))).length) return false;
  await db.delete(teamAction).where(eq(teamAction.id, id));
  return true;
}

export async function removeTeamActionAsPractitioner(db: Db, orgId: string, id: string): Promise<boolean> {
  if (!(await listTeamActions(db, orgId, id)).length) return false;
  await db.delete(teamAction).where(eq(teamAction.id, id));
  return true;
}

/** Marking a finished action done again keeps the day it was finished. */
async function writeStatus(db: Db, id: string, status: ActionStatus) {
  const today = isoDay(new Date());
  await db
    .update(teamAction)
    .set({ status, doneOn: status === "done" ? sql`coalesce(${teamAction.doneOn}, ${today}::date)` : null, updatedAt: new Date() })
    .where(eq(teamAction.id, id));
}

/** A manager sets the status of an action for a team they manage. */
export async function setTeamActionStatus(db: Db, orgId: string, userId: string, id: string, status: ActionStatus): Promise<boolean> {
  if (!(await managerRows(db, orgId, userId, eq(teamAction.id, id))).length) return false;
  await writeStatus(db, id, status);
  return true;
}

/** Every agreed action in the organization, for practitioners only. */
export function listTeamActions(db: Db, orgId: string, id?: string): Promise<TeamActionRow[]> {
  return db
    .select(fields)
    .from(teamAction)
    .innerJoin(team, and(eq(team.id, teamAction.teamId), eq(team.orgId, orgId)))
    .innerJoin(assessment, and(eq(assessment.id, teamAction.assessmentId), eq(assessment.orgId, orgId)))
    .where(id ? eq(teamAction.id, id) : undefined)
    .orderBy(asc(teamAction.createdAt));
}

/** A practitioner sets the status of any agreed action in their organization. */
export async function setTeamActionStatusAsPractitioner(db: Db, orgId: string, id: string, status: ActionStatus): Promise<boolean> {
  if (!(await listTeamActions(db, orgId, id)).length) return false;
  await writeStatus(db, id, status);
  return true;
}
