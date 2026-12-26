/**
 * One sample survey with made-up answers, for a new organization that wants to
 * see a finished report before asking anyone. It is closed from the start and
 * can be removed in one step.
 *
 * It is known by its invites, not its name: a rerun has the same name, and a
 * real survey could too. Every made-up invite carries this mark in place of a
 * link's hash. No real link, code or cleaned-up invite can have it, and the
 * retention cleanup skips it, because it begins "deleted-" (retention.ts). They all count as answered, so a reopened
 * sample has nobody to remind.
 */
import { and, eq, exists, notExists, notLike, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { loadSampleAssessment } from "@/db/sample-org";
import { assessment, invite, organization } from "@/db/schema";
import { changeAssessmentStatus } from "./assessments";

const MARK = "deleted-sample-";

/** A survey made here, with nobody real added to it since. */
const isSample = (db: Db, orgId: string) => {
  const invites = db.select({ one: sql`1` }).from(invite).where(eq(invite.assessmentId, assessment.id));
  const real = db
    .select({ one: sql`1` })
    .from(invite)
    .where(and(eq(invite.assessmentId, assessment.id), notLike(invite.tokenHash, `${MARK}%`)));
  return and(eq(assessment.orgId, orgId), exists(invites), notExists(real));
};

/** Add the sample, or find the one already there. Only for an organization with no surveys of its own yet; null otherwise. */
export async function addSampleSurvey(db: Db, orgId: string): Promise<string | null> {
  return db.transaction(async (t) => {
    const tx = t as unknown as Db;
    // One at a time, so two presses can't make two samples.
    await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).for("update");
    const [there] = await tx.select({ id: assessment.id }).from(assessment).where(isSample(tx, orgId));
    if (there) return there.id;
    if (await tx.$count(assessment, and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey")))) return null;
    const id = await loadSampleAssessment(tx, orgId, undefined, false);
    await tx.update(invite).set({ used: true, tokenHash: sql`${MARK} || ${invite.id}::text` }).where(eq(invite.assessmentId, id));
    await changeAssessmentStatus(tx, orgId, id, "close");
    return id;
  });
}

/** Remove the sample. A real survey is never touched, whatever its name, nor a sample someone has added real people to. */
export async function removeSampleSurvey(db: Db, orgId: string): Promise<boolean> {
  const removed = await db.delete(assessment).where(isSample(db, orgId)).returning({ id: assessment.id });
  return removed.length > 0;
}
