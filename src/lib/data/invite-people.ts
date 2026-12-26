/**
 * Copying work emails from the people list to a survey's list, so nobody has
 * to be typed twice. It goes one way and keeps nothing: the survey gets an
 * address and a group, exactly as if they had been pasted, with no link back
 * to the person. Not offered in pseudonymous mode, where the people list
 * shows codes and putting addresses beside team names would undo that.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { person, team } from "@/db/schema";
import { GROUP_MAX, type ParsedPerson } from "@/lib/invites/parse";
import { isPseudonymous } from "./pseudonyms";
import { listTeams } from "./people";

export type InviteChoice = { id: string; name: string; people: number };

type TeamGroups = { id: string; name: string; groupTags: string[] };

/**
 * The survey group for a team's people: the first group the team lists, so
 * its manager can see the results, or else the team's own name. None if that
 * name is a group of another team, whose manager would get these answers.
 */
export function groupForTeam(t: TeamGroups, teams: TeamGroups[]): string | null {
  if (t.groupTags.length) return t.groupTags[0];
  const name = t.name.trim();
  const taken = teams.some((o) => o.id !== t.id && o.groupTags.some((g) => g.trim().toLowerCase() === name.toLowerCase()));
  return !name || taken || name.length > GROUP_MAX ? null : name;
}

/** Teams with people on them, and how many people there are in all. Null when there is nobody to offer. */
export async function inviteChoices(db: Db, orgId: string): Promise<{ total: number; teams: InviteChoice[] } | null> {
  if (await isPseudonymous(db, orgId)) return null;
  const [total, teams] = await Promise.all([db.$count(person, eq(person.orgId, orgId)), listTeams(db, orgId)]);
  if (!total) return null;
  return { total, teams: teams.filter((t) => t.people > 0).map(({ id, name, people }) => ({ id, name, people })) };
}

/** Addresses for one team, or for everyone when `teamId` is null, each with their team's group if wanted. */
export async function peopleToInvite(db: Db, orgId: string, teamId: string | null, withGroups: boolean): Promise<ParsedPerson[]> {
  if (await isPseudonymous(db, orgId)) return [];
  const [rows, teams] = await Promise.all([
    db
      .select({ email: person.email, teamId: person.teamId })
      .from(person)
      .where(and(eq(person.orgId, orgId), teamId ? eq(person.teamId, teamId) : undefined))
      .orderBy(asc(person.email)),
    db.select({ id: team.id, name: team.name, groupTags: team.groupTags }).from(team).where(eq(team.orgId, orgId)),
  ]);
  const groups = new Map(withGroups ? teams.map((t) => [t.id, groupForTeam(t, teams)]) : []);
  const seen = new Set<string>();
  return rows.flatMap((r, i) => {
    const email = r.email.trim().toLowerCase();
    if (!email || seen.has(email)) return [];
    seen.add(email);
    return [{ email, group: (r.teamId && groups.get(r.teamId)) || null, line: i + 1 }];
  });
}
