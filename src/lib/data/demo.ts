/**
 * Demo organizations for the public demo site (DEMO_MODE=on). Each visitor
 * gets their own organization with sample data, deleted after DEMO_HOURS.
 */
import { and, count, eq, gte, inArray, isNotNull, lt } from "drizzle-orm";
import type { Db } from "@/db";
import { loadSampleAssessment, loadSampleChange, loadSampleTeams } from "@/db/sample-org";
import { loadSampleOverlap } from "@/db/sample-overlap";
import { loadSampleRelease5, loadSampleYear } from "@/db/sample-release5";
import { loadSampleSurvey } from "@/db/sample-survey";
import { loadSampleTraining } from "@/db/sample-training";
import { loadSampleTalent } from "@/db/sample-talent";
import { organization, user } from "@/db/schema";
import { DEMO_HOURS } from "@/lib/demo";
import { createOrganizationForUser } from "./organizations";

export const DEMO_ORG_NAME = "Demo Organization";
/** At most this many demo visitors a day, to keep a free database small. */
export const MAX_DEMOS_PER_DAY = 500;

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

export type DemoView = "practitioner" | "manager";

/**
 * Give a demo visitor an organization with the sample assessment, change,
 * teams and plans, 360s, a cohort, talent reviews and succession, and the
 * Release 5 sample (a year of impact, access codes, a fairness field), and
 * two overlapping changes for the change load page, an employee survey with
 * 48 responses and a training program. As a practitioner they own it (the teams have no
 * manager). As a manager they manage Operations instead, and the
 * organization has no owner.
 */
export async function setUpDemoOrg(db: Db, userId: string, view: DemoView = "practitioner"): Promise<string> {
  const orgId = await createOrganizationForUser(db, userId, DEMO_ORG_NAME);
  // A visitor is waiting: what doesn't depend on the rest loads at the same time.
  await Promise.all([
    loadSampleAssessment(db, orgId),
    loadSampleYear(db, orgId),
    loadSampleTraining(db, orgId),
    loadSampleSurvey(db, orgId),
    (async () => {
      await loadSampleChange(db, orgId);
      const managerId = await loadSampleTeams(db, orgId, view === "manager" ? { manager: { userId } } : {});
      await loadSampleTalent(db, orgId, { managerId });
    })(),
  ]);
  await loadSampleRelease5(db, orgId);
  await loadSampleOverlap(db, orgId);
  return orgId;
}

/** Delete demo visitors (and their organizations) older than `hours`. Returns how many. */
export async function deleteOldDemos(db: Db, hours = DEMO_HOURS): Promise<number> {
  const old = await db
    .select({ id: user.id, orgId: user.organizationId })
    .from(user)
    .where(and(eq(user.isAnonymous, true), lt(user.createdAt, hoursAgo(hours))));
  if (old.length === 0) return 0;
  const orgIds = old.flatMap((u) => (u.orgId ? [u.orgId] : []));
  if (orgIds.length) await db.delete(organization).where(inArray(organization.id, orgIds));
  await db.delete(user).where(inArray(user.id, old.map((u) => u.id)));
  return old.length;
}

/** Demo visitors in the last day. */
export async function recentDemoCount(db: Db): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(user)
    .where(and(eq(user.isAnonymous, true), isNotNull(user.organizationId), gte(user.createdAt, hoursAgo(24))));
  return row.n;
}
