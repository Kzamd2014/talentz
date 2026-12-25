/**
 * Which groups each change affects. This comes only from what practitioners
 * typed: groups recorded under "Who is affected", the groups on the
 * stakeholder map and the group tags on emailed survey invites, with tags
 * shown as the team they belong to. Access codes are left out: withdrawing
 * unused ones keeps the used ones, so their groups would show who has
 * answered. Stakeholder names are never read, and neither are responses:
 * saying a group has answered would give away response counts under the floor.
 * 360s are left out, since their tags are rater groups. Practitioners only.
 */
import { and, asc, eq, isNotNull } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, changeImpact, invite, stakeholder, team } from "@/db/schema";
import { overallSize } from "@/lib/affected/validate";
import { groupKey } from "@/lib/changes/load";

export async function affectedGroups(db: Db, orgId: string) {
  const [recorded, mapped, invited, teams] = await Promise.all([
    db
      .select({ changeId: changeImpact.changeId, group: changeImpact.group, sizes: changeImpact.sizes })
      .from(changeImpact)
      .where(eq(changeImpact.orgId, orgId))
      .orderBy(asc(changeImpact.group)),
    db
      .selectDistinct({ changeId: stakeholder.changeId, group: stakeholder.group })
      .from(stakeholder)
      .where(and(eq(stakeholder.orgId, orgId), isNotNull(stakeholder.group)))
      .orderBy(asc(stakeholder.group)),
    db
      .selectDistinct({ changeId: assessment.changeId, group: invite.groupTag })
      .from(invite)
      .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
      .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey"), eq(invite.kind, "email"), isNotNull(assessment.changeId), isNotNull(invite.groupTag)))
      .orderBy(asc(invite.groupTag)),
    db.select({ name: team.name, tags: team.groupTags }).from(team).where(eq(team.orgId, orgId)),
  ]);
  const teamOf = new Map(teams.flatMap((t) => t.tags.map((tag) => [groupKey(tag), t.name] as const)));
  // A team's own name wins over another team's tag.
  for (const t of teams) teamOf.set(groupKey(t.name), t.name);
  /** The team a group belongs to, or the group as typed. */
  const shownAs = (group: string) => teamOf.get(groupKey(group)) ?? group.trim();

  const groups = new Map<string, Map<string, string>>();
  for (const { changeId, group } of [...recorded, ...mapped, ...invited]) {
    if (!changeId || !group?.trim()) continue;
    const name = shownAs(group);
    const mine = groups.get(changeId) ?? new Map<string, string>();
    if (!mine.has(groupKey(name))) mine.set(groupKey(name), name);
    groups.set(changeId, mine);
  }
  // A team recorded under more than one of its tags counts at its biggest size.
  const sizes = new Map<string, Record<string, number>>();
  for (const { changeId, group, sizes: parts } of recorded) {
    const size = overallSize(parts);
    if (!size) continue;
    const key = groupKey(shownAs(group));
    const mine = sizes.get(changeId) ?? {};
    mine[key] = Math.max(mine[key] ?? 0, size);
    sizes.set(changeId, mine);
  }
  return {
    shownAs,
    /** How big a change is for each group it was recorded for, 1 to 3, by groupKey. */
    sizesFor: (changeId: string) => sizes.get(changeId) ?? {},
    /** A change's groups, each named once. */
    namesFor: (changeId: string) => [...(groups.get(changeId)?.values() ?? [])],
  };
}
