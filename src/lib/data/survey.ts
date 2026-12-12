/**
 * Looking up a private link for the public survey pages. Nothing here needs
 * or checks a practitioner session: the token itself is the permission.
 */
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, invite, organization } from "@/db/schema";
import { hashToken, looksLikeToken } from "@/lib/invites/token";
import { isAcceptingAnswers } from "./assessments";

export type LinkState =
  | { state: "invalid" }
  | { state: "closed" }
  | { state: "used" }
  | { state: "open"; inviteId: string; assessmentId: string; assessmentName: string; orgName: string; closeAt: Date | null };

export async function lookUpLink(db: Db, token: string, now = new Date()): Promise<LinkState> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const [row] = await db
    .select({
      inviteId: invite.id,
      used: invite.used,
      sentAt: invite.sentAt,
      assessmentId: assessment.id,
      assessmentName: assessment.name,
      status: assessment.status,
      closeAt: assessment.closeAt,
      orgName: organization.name,
    })
    .from(invite)
    .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(eq(invite.tokenHash, hashToken(token)));

  if (!row || !row.sentAt || row.status === "draft") return { state: "invalid" };
  if (!isAcceptingAnswers(row, now)) return { state: "closed" };
  if (row.used) return { state: "used" };
  return {
    state: "open",
    inviteId: row.inviteId,
    assessmentId: row.assessmentId,
    assessmentName: row.assessmentName,
    orgName: row.orgName,
    closeAt: row.closeAt,
  };
}
