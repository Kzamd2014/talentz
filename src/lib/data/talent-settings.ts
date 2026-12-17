/**
 * Talent data settings (Release 4 task 13): whether managers can propose
 * placements, and whether a person sees their own agreed placement on their
 * plan page (off by default). Checked on the server where each is used:
 * proposePlacement and getPersonPlan. Succession never reaches the person.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { organization, talentPlacement, talentReview } from "@/db/schema";
import { type Box, boxOf } from "@/lib/reviews/boxes";

export type TalentSettings = { managersCanPropose: boolean; sharePlacementWithPerson: boolean };

export async function getTalentSettings(db: Db, orgId: string): Promise<TalentSettings | null> {
  const [row] = await db
    .select({ managersCanPropose: organization.managersCanPropose, sharePlacementWithPerson: organization.sharePlacementWithPerson })
    .from(organization)
    .where(eq(organization.id, orgId));
  return row ?? null;
}

export async function saveTalentSettings(db: Db, orgId: string, settings: TalentSettings): Promise<boolean> {
  const rows = await db.update(organization).set(settings).where(eq(organization.id, orgId)).returning({ id: organization.id });
  return rows.length > 0;
}

/**
 * The person's own agreed placement from their latest closed talent review,
 * for their plan page, or null. Only when the organization shares placements
 * with people; never an open review, a proposal or a note.
 */
export type SharedPlacement = { review: string; date: string; box: Pick<Box, "box" | "name" | "performance" | "potential" | "meaning"> };

export async function placementForPerson(db: Db, orgId: string, personId: string): Promise<SharedPlacement | null> {
  const settings = await getTalentSettings(db, orgId);
  if (!settings?.sharePlacementWithPerson) return null;
  const [row] = await db
    .select({ review: talentReview.name, date: talentReview.reviewOn, performance: talentPlacement.performance, potential: talentPlacement.potential })
    .from(talentPlacement)
    .innerJoin(talentReview, and(eq(talentReview.id, talentPlacement.reviewId), eq(talentReview.orgId, orgId), eq(talentReview.status, "closed")))
    // Their latest closed review, placed or not: if they were left unplaced there, nothing older shows.
    .where(eq(talentPlacement.personId, personId))
    .orderBy(desc(talentReview.reviewOn), desc(talentReview.closedAt))
    .limit(1);
  const box = row ? boxOf(row) : null;
  // Only what the person's page shows: never the suggested next step.
  return row && box
    ? { review: row.review, date: row.date, box: { box: box.box, name: box.name, performance: box.performance, potential: box.potential, meaning: box.meaning } }
    : null;
}
