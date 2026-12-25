/**
 * What a manager sees of survey results: their own teams only, only once the
 * assessment is finished, and only what the org-level rules already allow.
 *
 * - The assessment must pass the floor overall (getResults) and be finished
 *   (its results frozen). Open assessments show nothing, so a manager can't
 *   compare readings before and after one person answers.
 * - Teams are checked with teamsToShow against ALL the organization's teams,
 *   so what is shown is the same whichever teams a manager has, and two
 *   managers comparing views learn nothing more than either alone.
 * - The figures are worked out once, at the first read after freezing, and
 *   stored with the assessment (frozenTeamResults), so later changes to a
 *   team's survey groups or managers can't be compared against them.
 *
 * Managers get section averages, targets and gaps, change since the earlier
 * round, and the names of keyword themes that at least the floor of people
 * mentioned. Never response counts, rating spreads, comments, invites or
 * other teams. Every function takes the manager's own user id and
 * organization id from the session.
 */
import { and, asc, eq, isNotNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, type FrozenTeamResults, managerTeam, team } from "@/db/schema";
import { countFor, scoreShown } from "@/lib/privacy/floor";
import type { Pieces, Reading } from "@/lib/privacy/history";
import { type ChangeRow, compareScores, type Scores } from "@/lib/scoring/score";
import { teamsToShow } from "@/lib/scoring/teams";
import { themeComments } from "@/lib/themes/keywords";
import { countResponses, loadResponses } from "./response-data";
import { commentShown, earlierReadings, getResults } from "./results";

export type ManagerTeam = { id: string; name: string; tags: string[] };

/** The manager's teams, in their organization. */
export async function managerTeams(db: Db, orgId: string, userId: string): Promise<ManagerTeam[]> {
  const rows = await db
    .select({ id: team.id, name: team.name, tags: team.groupTags })
    .from(managerTeam)
    .innerJoin(team, and(eq(team.id, managerTeam.teamId), eq(team.orgId, orgId)))
    .where(eq(managerTeam.userId, userId))
    .orderBy(asc(team.name));
  return rows;
}

/**
 * Finished assessments in which at least one of the manager's teams is shown,
 * newest first. Names and dates only. Never based on whether anyone in a team
 * has answered, so the list says nothing about who took part.
 */
export async function teamAssessments(db: Db, orgId: string, userId: string) {
  const teams = await managerTeams(db, orgId, userId);
  if (!teams.length) return [];
  const finished = await db
    .select({ id: assessment.id, name: assessment.name, round: assessment.round, status: assessment.status, createdAt: assessment.createdAt })
    .from(assessment)
    .where(
      and(
        eq(assessment.orgId, orgId),
        // A 360 is about one person, never a team result.
        eq(assessment.kind, "survey"),
        ne(assessment.status, "draft"),
        sql`(${assessment.status} = 'closed' or (${assessment.closeAt} is not null and ${assessment.closeAt} <= now()))`,
      ),
    )
    .orderBy(sql`${assessment.createdAt} desc`);
  const listed = [];
  for (const a of finished) {
    const snapshot = await teamSnapshot(db, orgId, a.id);
    if (snapshot && teams.some((t) => snapshot.teams[t.id])) listed.push(a);
  }
  return listed;
}

export type TeamSection = { name: string; mean: number | null; target: number | null; gap: number | null };
export type TeamChange = { round: number; overall: ChangeRow; rows: ChangeRow[] };
export type TeamResult =
  | { teamId: string; name: string; state: "not-enough" }
  | {
      teamId: string;
      name: string;
      state: "ready";
      overall: number | null;
      sections: TeamSection[];
      /** Keyword themes that at least the floor of the team's people mentioned: names only. */
      themes: string[];
      change: TeamChange | null;
    };

export type TeamResultsView =
  | { state: "not-found" }
  | { state: "not-enough"; name: string }
  | { state: "ready"; name: string; sectionLabel: "competency" | "theme" | "section"; teams: TeamResult[] };

export type TeamFigures = { scores: Scores; themes: string[] };
export type Snapshot = { name: string; sectionLabel: "competency" | "theme" | "section"; teams: Record<string, TeamFigures | null> };
/** One team as stored: the survey groups it was worked out with, how many people that was, and the figures (null when withheld). */
type StoredTeam = { tags: string[]; count: number; figures: TeamFigures | null; /** Made after the first figures: never shown. */ late?: true };
const TEAM_RESULTS_VERSION = 2;

/**
 * Every team's figures for one finished assessment, from the stored snapshot
 * or worked out and stored now. Null while the assessment is open, locked
 * overall, or not the organization's.
 *
 * A snapshot managers may have seen is never thrown away. When a reopened
 * survey closes again, each team keeps the survey groups it had before, and
 * its new figures replace the old ones only if they are safe beside every
 * organization and team figure shown before (teamsToShow, with the history).
 * Otherwise the old figures stay, so a manager can't compare readings either
 * side of 1 to 4 new answers or of a team's groups being narrowed. A team made
 * after the first figures never shows for that survey: it could split groups
 * that have only been shown together.
 */
export async function teamSnapshot(db: Db, orgId: string, assessmentId: string): Promise<Snapshot | null> {
  const overall = await getResults(db, orgId, assessmentId);
  if (overall.state !== "ready" || !overall.frozenAt) return null;
  const base = { name: overall.name, sectionLabel: overall.sectionLabel };
  const [row] = await db
    .select({ frozenAt: assessment.resultsFrozenAt, stored: assessment.frozenTeamResults, overall: assessment.frozenResults, ongoing: assessment.ongoing })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), isNotNull(assessment.resultsFrozenAt)));
  if (!row?.frozenAt) return null;
  const frozenAt = row.frozenAt.toISOString();
  const previous = row.stored?.version === TEAM_RESULTS_VERSION ? (row.stored.teams as Record<string, StoredTeam>) : null;
  if (previous && row.stored!.frozenAt === frozenAt) return { ...base, teams: figuresOf(previous) };

  const history = await earlierReadings(db, { id: assessmentId, ongoing: row.ongoing, frozen: row.overall, frozenTeams: row.stored });
  const at = history.length - 1;
  const shownBefore = row.stored?.readings;
  const save = async (teams: Record<string, StoredTeam>, readings: FrozenTeamResults["readings"]): Promise<Snapshot | null> => {
    const stored: FrozenTeamResults = { version: TEAM_RESULTS_VERSION, frozenAt, teams, ...(readings ? { readings } : {}) };
    // Only the first reader stores it, so two at once can't disagree.
    const [saved] = await db
      .update(assessment)
      .set({ frozenTeamResults: stored })
      .where(
        and(
          eq(assessment.id, assessmentId),
          eq(assessment.resultsFrozenAt, row.frozenAt!),
          row.stored ? sql`${assessment.frozenTeamResults} = ${JSON.stringify(row.stored)}::jsonb` : sql`${assessment.frozenTeamResults} is null`,
        ),
      )
      .returning({ id: assessment.id });
    return saved ? { ...base, teams: figuresOf(teams) } : teamSnapshot(db, orgId, assessmentId);
  };
  // The organization's figures are the same as last time, or what teams were shown before isn't known: nothing moves.
  if (previous && (!shownBefore || shownBefore.some((r) => r.at === at))) return save(previous, shownBefore);

  // Nothing says which responses the overall figures counted, and there are more now: a team could give the extra ones away.
  if (!row.overall?.included && (await countResponses(db, assessmentId)) !== overall.responses) return { ...base, teams: previous ? figuresOf(previous) : {} };

  const allTeams = await db.select({ id: team.id, tags: team.groupTags }).from(team).where(eq(team.orgId, orgId));
  // Teams already in the snapshot keep the groups they were worked out with.
  const inTime = allTeams.filter((t) => !previous || (previous[t.id] && !previous[t.id].late));
  const { teams: fresh, pieces } = await computeTeams(
    db,
    assessmentId,
    inTime.map((t) => ({ id: t.id, tags: previous?.[t.id]?.tags ?? t.tags })),
    // Only the responses in the frozen overall figures: those can leave out up
    // to 4 late ones, and a team counting them would give those away.
    row.overall?.included,
    row.overall?.commentWriters,
    history,
  );
  const teams: Record<string, StoredTeam> = {};
  for (const t of allTeams) {
    const now = fresh[t.id];
    if (!now) teams[t.id] = { tags: t.tags, count: 0, figures: null, late: true };
    else teams[t.id] = now.figures ? now : (previous?.[t.id] ?? now);
  }
  return save(teams, history.length ? [...(shownBefore ?? []), { at, pieces }] : undefined);
}

function figuresOf(teams: Record<string, StoredTeam>): Snapshot["teams"] {
  return Object.fromEntries(Object.entries(teams).map(([id, t]) => [id, t.figures]));
}

/** Each team's figures from the responses as they are now. */
async function computeTeams(
  db: Db,
  assessmentId: string,
  teams: { id: string; tags: string[] }[],
  included?: string[],
  /** Only comments the overall figures show may feed a theme. */
  commentWriters?: Record<string, string[]>,
  /** What the organization's results and its teams showed at each reading. */
  history?: Reading[],
): Promise<{ teams: Record<string, StoredTeam>; pieces: Pieces }> {
  const loaded = await loadResponses(db, assessmentId);
  const { competencies, items } = loaded;
  const only = included ? new Set(included) : null;
  const scoring = (only ? loaded.responses.filter((r) => only.has(r.id)) : loaded.responses).map((r) => ({
    ...r,
    answers: r.answers.map((a) => (commentShown({ ...a, responseId: r.id }, commentWriters) ? a : { ...a, comment: null })),
  }));

  const ratingIds = items.filter((i) => i.type === "rating").map((i) => i.id);
  const visible = teamsToShow(scoring, teams, ratingIds, history);
  const result: Record<string, StoredTeam> = {};
  for (const t of teams) {
    const tags = new Set(t.tags.map((tag) => tag.trim().toLowerCase()));
    const count = scoring.filter((r) => r.groupTag !== null && tags.has(r.groupTag.trim().toLowerCase())).length;
    if (!visible.shown.has(t.id)) {
      result[t.id] = { tags: t.tags, count, figures: null };
      continue;
    }
    const leaveOut = visible.withheld.get(t.id)!;
    const set = visible.members.get(t.id)!;
    const trimmed = set.map((r) => ({ ...r, answers: r.answers.filter((a) => !leaveOut.has(a.itemId)) }));
    // One text per person, so a theme counts people, not comments.
    const perPerson = set
      .map((r) => r.answers.map((a) => a.comment ?? "").filter((c) => c.trim()).join("\n"))
      .filter((text) => text.trim())
      .map((text) => ({ itemId: "", question: "", text }));
    const themes = themeComments(perPerson)
      .filter((th) => countFor(th.count, "shared") !== null)
      .map((th) => th.name);
    result[t.id] = { tags: t.tags, count, figures: { scores: scoreShown(competencies, items, trimmed), themes } };
  }
  return { teams: result, pieces: visible.pieces };
}

/** The manager's teams' results for one assessment. Only assessments in their organization. */
export async function getTeamResults(db: Db, orgId: string, userId: string, assessmentId: string): Promise<TeamResultsView> {
  const [found] = await db
    .select({ name: assessment.name, status: assessment.status, parentId: assessment.parentAssessmentId })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!found || found.status === "draft") return { state: "not-found" };
  const teams = await managerTeams(db, orgId, userId);
  const now = await teamSnapshot(db, orgId, assessmentId);
  if (!now) return { state: "not-enough", name: found.name };

  let before: Snapshot | null = null;
  let round = 0;
  if (found.parentId) {
    const [parent] = await db
      .select({ round: assessment.round })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, found.parentId)));
    if (parent) {
      round = parent.round;
      before = await teamSnapshot(db, orgId, found.parentId);
    }
  }

  return {
    state: "ready",
    name: now.name,
    sectionLabel: now.sectionLabel,
    teams: teams.map((t): TeamResult => {
      const figures = now.teams[t.id];
      if (!figures) return { teamId: t.id, name: t.name, state: "not-enough" };
      const earlier = before?.teams[t.id];
      return {
        teamId: t.id,
        name: t.name,
        state: "ready",
        overall: figures.scores.overall.mean,
        sections: figures.scores.competencies
          .filter((c) => c.items.length > 0)
          .map((c) => ({ name: c.name, mean: c.mean, target: c.target, gap: c.gap })),
        themes: figures.themes,
        change: earlier ? { round, ...compareScores(earlier.scores, figures.scores) } : null,
      };
    }),
  };
}
