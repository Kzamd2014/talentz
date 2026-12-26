/**
 * Check-in reminders, sent by the daily job a week before each plan's next
 * check-in: one to the person in the plan, one to each practitioner in the
 * organization and, only while the person shares the plan, one to each
 * manager of the person's team. When many are due at once, practitioners get
 * one summary instead. Never for a closed plan: each plan is locked and checked
 * again just before its emails go out. Turned off in the demo.
 */
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { devPlan, managerTeam, organization, person, team, user } from "@/db/schema";
import { isDemo } from "@/lib/demo";
import { addDays, isoDay, REMINDER_DAYS_BEFORE } from "@/lib/dev-plans/check-ins";
import { checkInsSummaryEmail, managerCheckInEmail, personCheckInEmail, practitionerCheckInEmail, sendEmail, type Email } from "@/lib/email";
import { appUrl } from "@/lib/app-url";
import { hashToken, newToken, planUrl } from "@/lib/invites/token";
import { postCheckInsNotice } from "./channels";
import { personLabel } from "./pseudonyms";

/** With more than this due in an organization, practitioners get one summary rather than an email for each. */
export const SUMMARIZE_OVER = 10;
/** Plans reminded side by side. */
const AT_ONCE = 5;
/** Sets of plans in a row with nothing sent: the mail service is down or has had enough. The rest go tomorrow. */
const GIVE_UP_AFTER = 3;

export type ReminderTotals = { plans: number; emails: number; failed: number };

/** Plans whose next check-in is within the reminder window and not yet reminded. */
function dueNow(today: string) {
  return and(
    eq(devPlan.status, "open"),
    ne(devPlan.checkInRhythm, "none"),
    isNotNull(devPlan.nextCheckInOn),
    // Never about a date that has passed (say, a plan reopened months later).
    gte(devPlan.nextCheckInOn, today),
    lte(devPlan.nextCheckInOn, addDays(today, REMINDER_DAYS_BEFORE)),
    or(isNull(devPlan.reminderSentFor), sql`${devPlan.reminderSentFor} <> ${devPlan.nextCheckInOn}`),
  );
}

/** Owners and practitioners, not the demo's visitors. */
const practitionersOf = (db: Pick<Db, "select">, orgId: string) =>
  db
    .select({ email: user.email })
    .from(user)
    .where(
      and(
        eq(user.organizationId, orgId),
        inArray(user.organizationRole, ["owner", "practitioner"]),
        or(isNull(user.isAnonymous), eq(user.isAnonymous, false)),
      ),
    );

/** One email per practitioner for many plans. False when none went: then the whole organization waits for tomorrow. Plans left over today are counted again in tomorrow's. */
async function sendSummaries(db: Db, orgId: string, today: string, due: number, send: (email: Email) => Promise<void>): Promise<number | false> {
  const first = await db
    .select({ person: personLabel, title: devPlan.title, dueOn: devPlan.nextCheckInOn })
    .from(devPlan)
    .innerJoin(person, and(eq(person.id, devPlan.personId), eq(person.orgId, devPlan.orgId)))
    .innerJoin(organization, eq(organization.id, person.orgId))
    .where(and(eq(devPlan.orgId, orgId), dueNow(today)))
    .orderBy(asc(devPlan.nextCheckInOn), asc(personLabel))
    .limit(SUMMARIZE_OVER);
  const to = await practitionersOf(db, orgId);
  let sent = 0;
  for (const { email } of to) {
    try {
      await send(checkInsSummaryEmail({ to: email, count: due, first: first.map((p) => ({ ...p, dueOn: p.dueOn! })), url: `${appUrl()}/dashboard/plans` }));
      sent += 1;
    } catch {
      // Not logged in detail: a mail error can repeat the address.
      console.error("Check-in summary failed");
    }
  }
  return sent || !to.length ? sent : false;
}

export async function runCheckInReminders(
  db: Db,
  opts: { now?: Date; send?: (email: Email) => Promise<void>; demo?: boolean; /** Stop starting new plans after this many milliseconds. They are still due tomorrow. */ budget?: number } = {},
): Promise<ReminderTotals> {
  const now = opts.now ?? new Date();
  const send = opts.send ?? sendEmail;
  const stopAt = opts.budget ? Date.now() + opts.budget : Infinity;
  const totals: ReminderTotals = { plans: 0, emails: 0, failed: 0 };
  if (opts.demo ?? isDemo()) return totals;
  const today = isoDay(now);
  const due = await db.select({ id: devPlan.id, orgId: devPlan.orgId }).from(devPlan).where(dueNow(today)).orderBy(asc(devPlan.nextCheckInOn));
  /** Plans reminded per organization, for a count in the practitioners' channel. */
  const perOrg = new Map<string, number>();

  const dueIn = new Map<string, number>();
  for (const { orgId } of due) dueIn.set(orgId, (dueIn.get(orgId) ?? 0) + 1);
  const summarized = new Set<string>();
  const waiting = new Set<string>();
  for (const [orgId, n] of dueIn) {
    if (n <= SUMMARIZE_OVER) continue;
    const sent = await sendSummaries(db, orgId, today, n, send);
    if (sent === false) {
      waiting.add(orgId);
      totals.failed += 1;
    } else {
      summarized.add(orgId);
      totals.emails += sent;
    }
  }

  const remind = async ({ id, orgId }: { id: string; orgId: string }) => {
    try {
      const sent = await db.transaction(async (tx) => {
        const [plan] = await tx
          .select({
            id: devPlan.id,
            orgId: devPlan.orgId,
            personId: devPlan.personId,
            title: devPlan.title,
            dueOn: devPlan.nextCheckInOn,
            hasLink: sql<boolean>`${devPlan.linkTokenHash} is not null`,
            linkKind: devPlan.linkKind,
            shared: devPlan.sharedWithManager,
            sharedTeamId: devPlan.sharedTeamId,
          })
          .from(devPlan)
          .where(and(eq(devPlan.id, id), dueNow(today)))
          .for("update");
        // Closed, rescheduled or already reminded since the list was read.
        if (!plan?.dueOn) return null;
        const [who] = await tx
          .select({ name: person.name, email: person.email, label: personLabel, teamId: person.teamId, orgName: organization.name })
          .from(person)
          .innerJoin(organization, eq(organization.id, person.orgId))
          .where(and(eq(person.id, plan.personId), eq(person.orgId, plan.orgId)));
        if (!who) return null;
        const practitioners = summarized.has(orgId) ? [] : await practitionersOf(tx, plan.orgId);

        const managers =
          plan.shared && who.teamId && who.teamId === plan.sharedTeamId
            ? await tx
                .select({ email: user.email })
                .from(managerTeam)
                .innerJoin(team, and(eq(team.id, managerTeam.teamId), eq(team.orgId, plan.orgId)))
                .innerJoin(user, eq(user.id, managerTeam.userId))
                .where(and(eq(managerTeam.teamId, who.teamId), eq(user.organizationId, plan.orgId), eq(user.organizationRole, "manager")))
            : [];

        const emails: Email[] = [];
        const dashboardUrl = `${appUrl()}/dashboard/plans/${plan.id}`;
        for (const p of practitioners) {
          emails.push(practitionerCheckInEmail({ to: p.email, personName: who.label, planTitle: plan.title, dueOn: plan.dueOn, url: dashboardUrl }));
        }
        for (const m of managers) {
          emails.push(managerCheckInEmail({ to: m.email, personName: who.label, planTitle: plan.title, dueOn: plan.dueOn, url: `${appUrl()}/manager/plans/${plan.id}` }));
        }
        // The person hears only once they have been given a link. An emailed
        // link is replaced, so the reminder carries one that works; a copied
        // link was handed over some other way, so it is left alone.
        if (plan.hasLink) {
          let url: string | null = null;
          if (plan.linkKind === "email") {
            const token = newToken();
            await tx.update(devPlan).set({ linkTokenHash: hashToken(token), linkSentAt: now }).where(eq(devPlan.id, plan.id));
            url = planUrl(token);
          }
          emails.push(personCheckInEmail({ to: who.email, name: who.name, orgName: who.orgName, dueOn: plan.dueOn, url }));
        }
        await tx.update(devPlan).set({ reminderSentFor: plan.dueOn }).where(eq(devPlan.id, plan.id));
        // Sent inside the transaction: if any email fails, nothing is marked
        // and the new link is not kept, so tomorrow's run tries again. The
        // person's email goes last, so a new link never leaves in an email
        // unless everything else has gone.
        for (const email of emails) await send(email);
        return emails.length;
      });
      if (sent !== null) {
        perOrg.set(orgId, (perOrg.get(orgId) ?? 0) + 1);
        totals.plans += 1;
        totals.emails += sent;
      }
      return true;
    } catch (error) {
      totals.failed += 1;
      // The name only: a mail error's message can repeat the address.
      console.error("Check-in reminder failed", error instanceof Error ? error.name : "");
      return false;
    }
  };
  const plans = due.filter((d) => !waiting.has(d.orgId));
  let lost = 0;
  for (let i = 0; i < plans.length && lost < GIVE_UP_AFTER && Date.now() < stopAt; i += AT_ONCE) {
    const went = await Promise.all(plans.slice(i, i + AT_ONCE).map(remind));
    lost = went.some(Boolean) ? 0 : lost + 1;
  }
  // Slack or Teams, when set up: that some are due, never how many or whose. A failed post is noted, never thrown.
  for (const [orgId, n] of perOrg) {
    try {
      await postCheckInsNotice(db, orgId, n);
    } catch (error) {
      console.error("Check-in channel notice failed", error instanceof Error ? error.message : error);
    }
  }
  return totals;
}
