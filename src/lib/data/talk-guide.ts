import type { Db } from "@/db";
import { type TalkGuide, talkGuide } from "@/lib/report/talk-guide";
import { templateSuggestions } from "./plan";
import { getTeamResults } from "./team-results";

/**
 * The talk guide for one of the manager's own teams, or null. Reads only what
 * getTeamResults shows them, so a team that is hidden, unfinished or someone
 * else's gives the same null. The one addition is the template's action ideas,
 * which are template text and not worked out from answers.
 */
export async function getTalkGuide(
  db: Db,
  orgId: string,
  userId: string,
  assessmentId: string,
  teamId: string,
): Promise<{ survey: string; team: string; guide: TalkGuide } | null> {
  const view = await getTeamResults(db, orgId, userId, assessmentId);
  if (view.state !== "ready") return null;
  const team = view.teams.find((t) => t.teamId === teamId);
  if (team?.state !== "ready") return null;
  const guide = talkGuide(team, await templateSuggestions(db, orgId, assessmentId));
  return guide && { survey: view.name, team: team.name, guide };
}
