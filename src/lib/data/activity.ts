/**
 * The organization's activity record: which practitioner created, sent,
 * closed, reran or deleted an assessment, and who changed colleagues or AI
 * settings. It never records respondents, survey invite emails or answers;
 * the subject is only ever an assessment's name, a colleague's email or a
 * pseudonymous code (never the name behind it).
 *
 * Recording is best effort: a failure is logged and never stops the action.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { activity, activityAction, assessment, user } from "@/db/schema";

export type ActivityAction = (typeof activityAction.enumValues)[number];
export const ACTIVITY_LIMIT = 100;

export type Actor = { orgId: string; userId: string; email: string };

/** What the action was about. Assessment names are read in the actor's organization only. */
export type ActivitySubject = { assessmentId: string } | { colleagueId: string } | { colleagueEmail: string } | { code: string } | { text: string } | null;

async function subjectText(db: Db, orgId: string, subject: ActivitySubject): Promise<string | null> {
  if (!subject) return null;
  if ("assessmentId" in subject) {
    const [row] = await db
      .select({ name: assessment.name })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, subject.assessmentId)));
    return row?.name ?? null;
  }
  if ("colleagueId" in subject) {
    // Only called after the action checked this colleague is (or was) in the actor's organization.
    const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, subject.colleagueId));
    return row?.email ?? null;
  }
  if ("code" in subject) return subject.code;
  if ("text" in subject) return subject.text;
  return subject.colleagueEmail;
}

export async function recordActivity(db: Db, actor: Actor, action: ActivityAction, subject: ActivitySubject = null) {
  try {
    await db.insert(activity).values({
      organizationId: actor.orgId,
      userId: actor.userId,
      actorEmail: actor.email,
      action,
      subject: await subjectText(db, actor.orgId, subject),
    });
  } catch (error) {
    console.error("Could not record activity", error instanceof Error ? error.message : error);
  }
}

export type ActivityEntry = { id: string; who: string; action: ActivityAction; subject: string | null; at: Date };

/** The latest events in the organization, newest first. */
export async function listActivity(db: Db, orgId: string, limit = ACTIVITY_LIMIT): Promise<ActivityEntry[]> {
  return db
    .select({ id: activity.id, who: activity.actorEmail, action: activity.action, subject: activity.subject, at: activity.createdAt })
    .from(activity)
    .where(eq(activity.organizationId, orgId))
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(Math.min(Math.max(1, limit), ACTIVITY_LIMIT));
}

/** Plain words for each event, e.g. "closed" + "Spring pulse". */
export const ACTIVITY_WORDS: Record<ActivityAction, string> = {
  assessment_created: "created",
  assessment_opened: "opened",
  invitations_sent: "sent links for",
  reminders_sent: "sent reminders for",
  assessment_closed: "closed",
  assessment_reopened: "reopened",
  assessment_rerun: "started a new round of",
  assessment_deleted: "deleted",
  colleague_invited: "invited",
  colleague_invite_withdrawn: "withdrew the invite to",
  colleague_joined: "joined the organization",
  colleague_removed: "removed",
  colleague_made_owner: "gave owner rights to",
  person_removed: "removed someone from the people list",
  retention_cleanup: "deleted old data, as the retention settings say",
  retention_changed: "changed how long data is kept",
  ai_settings_changed: "changed the AI settings",
  report_shared: "made a share link for the report of",
  report_share_turned_off: "turned off a share link for the report of",
  pseudonymous_turned_on: "turned on pseudonymous mode",
  pseudonymous_turned_off: "turned off pseudonymous mode",
  name_revealed: "revealed the name behind",
  person_exported: "downloaded the data held about",
  people_imported: "imported people from a file:",
  api_key_created: "created the API key",
  api_key_revoked: "revoked the API key",
  api_called: "used the API:",
  talent_review_opened: "opened the talent review",
  talent_review_closed: "closed the talent review",
  talent_placement_changed: "changed a placement in the talent review",
  talent_proposal_sent: "proposed a placement in the talent review",
  talent_settings_changed: "changed the talent review settings",
  access_codes_added: "made access codes for",
  access_codes_withdrawn: "withdrew unused access codes for",
  channel_settings_changed: "changed the Slack or Teams settings",
  channel_post_failed: "couldn't post a message in the",
  fairness_field_added: "added the fairness field",
  fairness_field_changed: "changed the choices of the fairness field",
  fairness_field_removed: "removed the fairness field, and its values,",
  fairness_check_viewed: "looked at the fairness check for the talent review",
  fairness_360_viewed: "looked at the 360 fairness check for",
  impact_shared: "made an impact link for",
  impact_share_turned_off: "turned off the impact link for",
  directory_connected: "connected the staff directory from",
  directory_disconnected: "disconnected the staff directory from",
  directory_departments: "chose the staff directory departments to bring in:",
  directory_applied: "brought in people from the staff directory:",
  domain_added: "started proving the email domain",
  domain_verified: "proved the email domain",
  domain_removed: "removed the email domain",
  domain_lapsed: "stopped counting this email domain as proved, because its DNS record was gone for a week:",
  company_sign_in_saved: "saved the company sign-in settings",
  company_sign_in_on: "turned on company sign-in",
  company_sign_in_off: "turned off company sign-in",
  company_sign_in_removed: "removed company sign-in",
  company_sign_in_unlinked: "reset who is linked to company sign-in",
};
