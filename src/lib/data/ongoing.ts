/**
 * Turning a draft survey into an ongoing one (and back), and remembering who
 * was already asked after their address is deleted. The rules an ongoing
 * survey follows are in src/lib/survey/ongoing.ts.
 */
import { createHmac } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, invite } from "@/db/schema";
import { mailbox } from "@/lib/feedback/groups";

export type SetOngoingResult = "ok" | "not-found" | "not-draft" | "has-codes" | "same-person" | "scheduled";

/**
 * Only a draft team survey can change. Groups already typed for its people
 * are cleared, because an ongoing survey has none, and no one may be on its
 * list under two spellings of one address, or they would count twice.
 */
export async function setOngoing(db: Db, orgId: string, id: string, on: boolean): Promise<SetOngoingResult> {
  return db.transaction(async (tx) => {
    // The same row lock as adding people, codes and links.
    const [a] = await tx
      .select({ status: assessment.status, opensOn: assessment.opensOn })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, id), eq(assessment.kind, "survey")))
      .for("update");
    if (!a) return "not-found";
    if (a.status !== "draft") return "not-draft";
    // An ongoing survey already stays open, so it doesn't repeat.
    if (on && a.opensOn) return "scheduled";
    if (on) {
      const [{ codes }] = await tx
        .select({ codes: count() })
        .from(invite)
        .where(and(eq(invite.assessmentId, id), eq(invite.kind, "code")));
      if (codes > 0) return "has-codes";
      const list = await tx.select({ email: invite.email }).from(invite).where(eq(invite.assessmentId, id));
      if (new Set(list.map((i) => mailbox(i.email))).size < list.length) return "same-person";
      await tx.update(invite).set({ groupTag: null }).where(eq(invite.assessmentId, id));
    }
    await tx
      .update(assessment)
      .set({ ongoing: on, ...(on ? { channelReminders: false } : {}) })
      .where(eq(assessment.id, id));
    return "ok";
  });
}

/** Starts the token hash of a row that only remembers that someone was asked. No link's hash can start this way. */
export const PAST_PERSON = "past-";

/**
 * The marker for one mailbox in one survey: a keyed hash, so an address can't
 * be guessed from it without the server's secret, and different in each survey.
 * If the secret is ever changed, people asked before can be added again.
 */
export const pastPersonHash = (assessmentId: string, email: string) =>
  `${PAST_PERSON}${createHmac("sha256", process.env.BETTER_AUTH_SECRET || "talentz-past-person").update(`${assessmentId}:${mailbox(email)}`).digest("base64url")}`;

/** The row kept in place of someone's invite. It is the same whether or not they answered, and says nothing about when. */
export const pastPerson = (assessmentId: string, email: string) => ({
  assessmentId,
  email: "",
  tokenHash: pastPersonHash(assessmentId, email),
  sentAt: null,
  used: false,
  createdAt: new Date(0),
});
