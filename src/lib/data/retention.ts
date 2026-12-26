/**
 * Retention: how long Talentz keeps personal data, and the daily cleanup that
 * applies each organization's settings. Results always stay.
 *
 * For every assessment that has closed (closed by hand, or its close date
 * passed):
 * - Saved progress that was never sent (draft answers) is deleted at once:
 *   it is the only place answers sit next to an invite.
 * - After `retentionInviteDays`, respondent email addresses, private
 *   links and access codes (their hashes) are deleted. The invite rows stay, emptied, so response rates
 *   still add up; the assessment can't be reopened after that.
 * - After `retentionCommentMonths`, word-for-word comments are deleted.
 *   The results are frozen first, and their keyword themes keep their names,
 *   counts and keywords but lose the example comments; AI themes lose their
 *   quotes.
 * An ongoing survey doesn't wait for its close: each person's address is
 * deleted, with any saved progress, when their link runs out (30 days after it
 * was first sent), whether or not they answered. What stays until the close is
 * a keyed hash of the address, so nobody can be added (and answer) twice.
 * Closed development plans are deleted after `retentionPlanMonths`, and
 * closed talent reviews with their placements after `retentionReviewMonths`.
 */
import { and, eq, inArray, isNotNull, like, lte, ne, notLike, or, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { pruneCodeTries } from "./code-attempts";
import { saveMonthlyBenchSnapshot } from "./impact";
import {
  activity,
  aiThemes,
  answer,
  assessment,
  devPlan,
  draftAnswer,
  type FrozenResults,
  invite,
  organization,
  raterSuggestion,
  response,
  talentReview,
} from "@/db/schema";
import type { RetentionSettings } from "@/lib/privacy/retention";
import { get360Results } from "./feedback-results";
import { PAST_PERSON, pastPerson } from "./ongoing";
import { linkCutoff } from "@/lib/survey/ongoing";
import { getResults } from "./results";

export { RETENTION_LIMITS, type RetentionField, type RetentionSettings, validateRetention } from "@/lib/privacy/retention";

export async function getRetentionSettings(db: Db, orgId: string): Promise<RetentionSettings | null> {
  const [row] = await db
    .select({
      inviteDays: organization.retentionInviteDays,
      commentMonths: organization.retentionCommentMonths,
      planMonths: organization.retentionPlanMonths,
      reviewMonths: organization.retentionReviewMonths,
    })
    .from(organization)
    .where(eq(organization.id, orgId));
  return row ?? null;
}

export async function saveRetentionSettings(db: Db, orgId: string, s: RetentionSettings): Promise<boolean> {
  const updated = await db
    .update(organization)
    .set({ retentionInviteDays: s.inviteDays, retentionCommentMonths: s.commentMonths, retentionPlanMonths: s.planMonths, retentionReviewMonths: s.reviewMonths })
    .where(eq(organization.id, orgId))
    .returning({ id: organization.id });
  return updated.length > 0;
}

/** When an assessment closed: the freeze time, else a close date that has passed. */
const closedAt = (a: { status: string; frozenAt: Date | null; closeAt: Date | null }, now: Date) =>
  a.frozenAt ?? (a.closeAt && a.closeAt <= now ? a.closeAt : a.status === "closed" ? now : null);

const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);
const addMonths = (d: Date, months: number) => {
  const out = new Date(d);
  out.setUTCMonth(out.getUTCMonth() + months);
  return out;
};

/** Frozen results without word-for-word comments: themes keep names, counts and keywords. */
function withoutComments(frozen: FrozenResults): FrozenResults {
  // A 360 snapshot never holds comments, only theme names and counts.
  if ((frozen as { kind?: string }).kind === "feedback_360") return frozen;
  const results = frozen.results as { comments?: unknown[]; themes?: { examples?: unknown[] }[] };
  return {
    ...frozen,
    ...(frozen.commentWriters ? { commentWriters: {} } : {}),
    results: {
      ...results,
      comments: [],
      themes: (results.themes ?? []).map((t) => ({ ...t, examples: [] })),
    },
  };
}

export type CleanupSummary = { drafts: number; invites: number; comments: number; plans: number; reviews: number };

/**
 * Sending answers and releasing results take rows out and put them back
 * (rewrite.ts) under this same lock. Without it, a cleanup at that moment
 * would pass over those rows and leave them as they were.
 */
async function lockAssessments(tx: Pick<Db, "select">, which: SQL | undefined) {
  await tx.select({ id: assessment.id }).from(assessment).where(which).orderBy(assessment.id).for("no key update");
}

/** Apply one organization's retention settings. Safe to run any number of times. */
export async function cleanUpOrganization(db: Db, orgId: string, now = new Date()): Promise<CleanupSummary> {
  const settings = await getRetentionSettings(db, orgId);
  // Whether something was due, not whether anything was found: an entry that appears
  // only when there was a comment or saved progress would say that someone left one.
  let due = false;
  const summary: CleanupSummary = { drafts: 0, invites: 0, comments: 0, plans: 0, reviews: 0 };
  if (!settings) return summary;

  const ongoing = db.select({ id: assessment.id }).from(assessment).where(and(eq(assessment.orgId, orgId), eq(assessment.ongoing, true)));
  const ranOut = await db.transaction(async (tx) => {
    await lockAssessments(tx, and(eq(assessment.orgId, orgId), eq(assessment.ongoing, true)));
    const gone = await tx
      .delete(invite)
      .where(and(inArray(invite.assessmentId, ongoing), ne(invite.email, ""), lte(invite.sentAt, linkCutoff(now))))
      .returning({ assessmentId: invite.assessmentId, email: invite.email });
    // Two spellings of one mailbox leave one marker.
    if (gone.length) await tx.insert(invite).values(gone.map((i) => pastPerson(i.assessmentId, i.email))).onConflictDoNothing({ target: invite.tokenHash });
    return gone.length;
  });
  summary.invites += ranOut;

  const candidates = await db
    .select({
      id: assessment.id,
      status: assessment.status,
      frozenAt: assessment.resultsFrozenAt,
      closeAt: assessment.closeAt,
      invitesDeletedAt: assessment.invitesDeletedAt,
      commentsDeletedAt: assessment.commentsDeletedAt,
    })
    .from(assessment)
    .where(
      and(
        eq(assessment.orgId, orgId),
        ne(assessment.status, "draft"),
        or(eq(assessment.status, "closed"), and(isNotNull(assessment.closeAt), lte(assessment.closeAt, now))),
      ),
    );

  for (const a of candidates) {
    const closed = closedAt(a, now);
    if (!closed) continue;

    // Unsent saved progress: never needed once the survey has closed.
    const invitesHere = db.select({ id: invite.id }).from(invite).where(eq(invite.assessmentId, a.id));
    const drafts = await db.delete(draftAnswer).where(inArray(draftAnswer.inviteId, invitesHere)).returning({ id: draftAnswer.id });
    summary.drafts += drafts.length;
    // Nobody can be added any more, so an ongoing survey's markers have done their job.
    await db.delete(invite).where(and(eq(invite.assessmentId, a.id), like(invite.tokenHash, `${PAST_PERSON}%`)));
    // A 360's rater suggestions are only needed until it closes.
    await db.delete(raterSuggestion).where(eq(raterSuggestion.assessmentId, a.id));

    if (!a.invitesDeletedAt && addDays(closed, settings.inviteDays) <= now) {
      due = true;
      // Empty the rows rather than delete them, so response rates still add up.
      // The new token hash is not a hash of any token, so no link can match it.
      const emptied = await db.transaction(async (tx) => {
        await lockAssessments(tx, eq(assessment.id, a.id));
        const rows = await tx
          .update(invite)
          .set({ email: "", tokenHash: sql`'deleted-' || ${invite.id}::text` })
          // Every row still holding a link or code hash, access codes (which have no email) included.
          .where(and(eq(invite.assessmentId, a.id), notLike(invite.tokenHash, "deleted-%")))
          .returning({ id: invite.id });
        await tx.update(assessment).set({ invitesDeletedAt: now }).where(eq(assessment.id, a.id));
        return rows.length;
      });
      summary.invites += emptied;
    }

    if (!a.commentsDeletedAt && addMonths(closed, settings.commentMonths) <= now) {
      due = true;
      // Freeze first, so scores and theme counts stay as they were.
      // (360s have their own reader, which freezes them the same way.)
      if ((await getResults(db, orgId, a.id)).state === "not-found") await get360Results(db, orgId, a.id);
      // One transaction, so a failed run can't mark comments deleted while AI quotes remain.
      const cleared = await db.transaction(async (tx) => {
        await lockAssessments(tx, eq(assessment.id, a.id));
        const [row] = await tx.select({ frozen: assessment.frozenResults }).from(assessment).where(eq(assessment.id, a.id));
        const responsesHere = tx.select({ id: response.id }).from(response).where(eq(response.assessmentId, a.id));
        const rows = await tx
          .update(answer)
          .set({ comment: null })
          .where(and(inArray(answer.responseId, responsesHere), isNotNull(answer.comment)))
          .returning({ id: answer.id });
        // AI summaries are written from the comments and can repeat them: keep only names and counts.
        const [ai] = await tx.select({ content: aiThemes.content }).from(aiThemes).where(eq(aiThemes.assessmentId, a.id));
        if (ai) {
          await tx
            .update(aiThemes)
            .set({ content: { themes: ai.content.themes.map((t) => ({ ...t, summary: "", quotes: [] })) } })
            .where(eq(aiThemes.assessmentId, a.id));
        }
        await tx
          .update(assessment)
          .set({ commentsDeletedAt: now, ...(row?.frozen ? { frozenResults: withoutComments(row.frozen) } : {}) })
          .where(eq(assessment.id, a.id));
        return rows.length;
      });
      summary.comments += cleared;
    }
  }

  // Closed development plans, with their goals and actions, a set time after closing.
  const cutoff = addMonths(now, -settings.planMonths);
  const plans = await db
    .delete(devPlan)
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.status, "closed"), isNotNull(devPlan.closedAt), lte(devPlan.closedAt, cutoff)))
    .returning({ id: devPlan.id });
  summary.plans += plans.length;

  // Closed talent reviews, with their placements, a set time after closing.
  const reviewCutoff = addMonths(now, -settings.reviewMonths);
  const reviews = await db
    .delete(talentReview)
    .where(
      and(
        eq(talentReview.orgId, orgId),
        eq(talentReview.status, "closed"),
        isNotNull(talentReview.closedAt),
        lte(talentReview.closedAt, reviewCutoff),
      ),
    )
    .returning({ id: talentReview.id });
  summary.reviews += reviews.length;

  if (due || ranOut || summary.plans || summary.reviews) {
    await db.insert(activity).values({ organizationId: orgId, userId: null, actorEmail: "Talentz", action: "retention_cleanup", subject: null });
  }
  return summary;
}

/** The daily cleanup for every organization. Returns totals for the log. */
export async function runRetention(db: Db, now = new Date()) {
  const orgs = await db.select({ id: organization.id }).from(organization);
  const totals: CleanupSummary & { organizations: number } = { drafts: 0, invites: 0, comments: 0, plans: 0, reviews: 0, organizations: orgs.length };
  for (const org of orgs) {
    try {
      const s = await cleanUpOrganization(db, org.id, now);
      totals.drafts += s.drafts;
      totals.invites += s.invites;
      totals.comments += s.comments;
      totals.plans += s.plans;
      totals.reviews += s.reviews;
    } catch (error) {
      // One organization's problem shouldn't stop the others.
      console.error("Retention cleanup failed for an organization", error instanceof Error ? error.message : error);
    }
    try {
      // Bench strength over time for the impact dashboard: counts only, once a month.
      await saveMonthlyBenchSnapshot(db, org.id, now);
    } catch (error) {
      console.error("Bench snapshot failed for an organization", error instanceof Error ? error.message : error);
    }
  }
  try {
    // Access code look-up counts are only needed for their 15-minute window.
    await pruneCodeTries(db, now.getTime());
  } catch (error) {
    console.error("Code look-up cleanup failed", error instanceof Error ? error.message : error);
  }
  return totals;
}

/** True when this assessment's emails or comments were deleted, so it can't be reopened. */
export const dataDeleted = (a: { invitesDeletedAt: Date | null; commentsDeletedAt: Date | null }) =>
  Boolean(a.invitesDeletedAt || a.commentsDeletedAt);

