/**
 * Change load across an organization's change projects. Who a change affects
 * comes only from what practitioners typed: the groups on its stakeholder map
 * and the group tags on its emailed survey invites, with tags shown as the
 * team they belong to. Access codes are left out: withdrawing unused ones
 * keeps the used ones, so their groups would show who has answered. Stakeholder names are never read, and neither are responses:
 * saying a group has answered would give away response counts under the floor.
 * 360s are left out, since their tags are rater groups. Practitioners only.
 */
import { and, asc, eq, isNotNull } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, change, invite, stakeholder, team } from "@/db/schema";
import { groupKey, type LoadView, loadView } from "@/lib/changes/load";
import { isoDay } from "@/lib/dev-plans/check-ins";

export async function getChangeLoad(db: Db, orgId: string, now = new Date()): Promise<LoadView> {
  const [changes, mapped, invited, teams] = await Promise.all([
    db
      .select({ id: change.id, name: change.name, startDate: change.startDate, goLiveDate: change.goLiveDate })
      .from(change)
      .where(eq(change.orgId, orgId)),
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

  const groups = new Map<string, Map<string, string>>();
  for (const { changeId, group } of [...mapped, ...invited]) {
    if (!changeId || !group?.trim()) continue;
    const name = teamOf.get(groupKey(group)) ?? group.trim();
    const mine = groups.get(changeId) ?? new Map<string, string>();
    if (!mine.has(groupKey(name))) mine.set(groupKey(name), name);
    groups.set(changeId, mine);
  }
  return loadView(
    changes.map((c) => ({ ...c, groups: [...(groups.get(c.id)?.values() ?? [])] })),
    isoDay(now),
  );
}
