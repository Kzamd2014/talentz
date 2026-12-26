/**
 * The organization's activity record: which practitioner created, sent,
 * closed, reran or deleted an assessment, and who changed colleagues or AI
 * settings. It never records respondents, survey invite emails or answers;
 * the subject is only ever an assessment's name, a colleague's email or a
 * pseudonymous code (never the name behind it).
 *
 * Recording is best effort: a failure is logged and never stops the action.
 */
import { and, desc, eq, gte, lt, ne, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db";
import { activity, activityAction, assessment, user } from "@/db/schema";
import { csvCell } from "@/lib/export/csv";
import { mustUseCompany } from "./company-required";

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
    // The name only: a database error's message repeats what was being saved, addresses included.
    console.error("Could not record activity", error instanceof Error ? error.name : "");
  }
}

/** Record something done over several calls once: skipped when the same person did the same within the hour. */
export async function recordActivityOnce(db: Db, actor: Actor, action: ActivityAction, subject: ActivitySubject) {
  let lately = 0;
  try {
    lately = await db.$count(
      activity,
      and(
        eq(activity.organizationId, actor.orgId),
        eq(activity.userId, actor.userId),
        eq(activity.action, action),
        sql`${activity.subject} is not distinct from ${await subjectText(db, actor.orgId, subject)}`,
        sql`${activity.createdAt} > now() - interval '1 hour'`,
      ),
    );
  } catch {
    // Recording it twice is better than not at all.
  }
  if (!lately) await recordActivity(db, actor, action, subject);
}

export type ActivityEntry = { id: string; who: string; action: ActivityAction; subject: string | null; at: Date };

/** The latest events in the organization, newest first. Everyone can see these, so sign-ins are left out. */
export async function listActivity(db: Db, orgId: string, limit = ACTIVITY_LIMIT): Promise<ActivityEntry[]> {
  return db
    .select({ id: activity.id, who: activity.actorEmail, action: activity.action, subject: activity.subject, at: activity.createdAt })
    .from(activity)
    .where(and(eq(activity.organizationId, orgId), ne(activity.action, "signed_in")))
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(Math.min(Math.max(1, limit), ACTIVITY_LIMIT));
}

/** Days as yyyy-mm-dd, in UTC, both included. Null means no limit on that side. */
export type LogPeriod = { from: string | null; to: string | null };

/** A real day from the address bar or a form, or null. */
export function logDay(raw: unknown): string | null {
  if (typeof raw !== "string" || !/^2\d{3}-\d{2}-\d{2}$/.test(raw)) return null;
  const day = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === raw ? raw : null;
}

function inPeriod(orgId: string, { from, to }: LogPeriod): SQL | undefined {
  return and(
    eq(activity.organizationId, orgId),
    from ? gte(activity.createdAt, new Date(`${from}T00:00:00Z`)) : undefined,
    to ? lt(activity.createdAt, new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000)) : undefined,
  );
}

const entry = { id: activity.id, who: activity.actorEmail, action: activity.action, subject: activity.subject, at: activity.createdAt };

/** One page of the full log, sign-ins included, for owners only. Page 1 is the newest. */
export async function activityLog(db: Db, orgId: string, period: LogPeriod, page = 1): Promise<{ entries: ActivityEntry[]; total: number; page: number; pages: number }> {
  const where = inPeriod(orgId, period);
  const total = await db.$count(activity, where);
  const pages = Math.max(1, Math.ceil(total / ACTIVITY_LIMIT));
  const at = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  const entries = await db
    .select(entry)
    .from(activity)
    .where(where)
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(ACTIVITY_LIMIT)
    .offset((at - 1) * ACTIVITY_LIMIT);
  return { entries, total, page: at, pages };
}

/** The most rows one file holds. */
export const EXPORT_LIMIT = 50_000;

/** The log as a CSV file for owners, newest first. */
export async function activityCsv(db: Db, orgId: string, period: LogPeriod): Promise<string> {
  const rows = await db.select(entry).from(activity).where(inPeriod(orgId, period)).orderBy(desc(activity.createdAt), desc(activity.id)).limit(EXPORT_LIMIT);
  const lines = rows.map((r) => [r.at.toISOString(), r.who, ACTIVITY_WORDS[r.action], r.subject ?? "", r.action].map(csvCell).join(","));
  // The mark at the start tells Excel the file is UTF-8.
  return `\uFEFF${[["Time (UTC)", "Who", "What", "About", "Code"].map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}

/** Note how an owner or practitioner signed in. Managers are left out: they may answer surveys, and a time could hint at who answered. */
export async function recordSignIn(db: Db, session: { userId: string; companyOrgId?: string | null }, path: string | undefined) {
  try {
    const [who] = await db
      .select({ email: user.email, orgId: user.organizationId, role: user.organizationRole, anonymous: user.isAnonymous, mustUseCompany })
      .from(user)
      .where(eq(user.id, session.userId));
    // Someone who has to use company sign-in and didn't isn't let in, so it isn't a sign-in.
    if (!who?.orgId || who.role === "manager" || who.anonymous || (who.mustUseCompany && !session.companyOrgId)) return;
    const how = session.companyOrgId
      ? "company sign-in"
      : path?.startsWith("/magic-link")
        ? "an email link"
        : path?.includes("/callback/")
          ? "Google or Microsoft"
          : null;
    if (how) await recordActivity(db, { orgId: who.orgId, userId: session.userId, email: who.email }, "signed_in", { text: how });
  } catch (error) {
    // Signing in matters more than noting it. The name only: a database error repeats what was being saved.
    console.error("Could not record a sign-in", error instanceof Error ? error.name : "");
  }
}

/** Sign-ins are kept for a year. */
export const SIGN_IN_LOG_DAYS = 365;

/** Part of the daily run. A failure is logged and stops nothing else in it. */
export async function clearOldSignIns(db: Db, now = new Date()): Promise<void> {
  try {
    await db.delete(activity).where(and(eq(activity.action, "signed_in"), lt(activity.createdAt, new Date(now.getTime() - SIGN_IN_LOG_DAYS * 86_400_000))));
  } catch (error) {
    console.error("Could not clear old sign-ins", error instanceof Error ? error.name : "");
  }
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
  company_sign_in_required: "made company sign-in required",
  company_sign_in_optional: "made company sign-in optional again",
  signed_in: "signed in with",
  activity_exported: "downloaded the activity log",
};
