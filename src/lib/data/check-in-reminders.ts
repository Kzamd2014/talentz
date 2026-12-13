/**
 * Check-in reminders, sent by the daily job a week before each plan's next
 * check-in: one to the person in the plan and one to each practitioner in
 * the organization. Never for a closed plan: each plan is locked and checked
 * again just before its emails go out. Turned off in the demo.
 */
import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { devPlan, organization, person, user } from "@/db/schema";
import { isDemo } from "@/lib/demo";
import { addDays, isoDay, REMINDER_DAYS_BEFORE } from "@/lib/dev-plans/check-ins";
import { personCheckInEmail, practitionerCheckInEmail, sendEmail, type Email } from "@/lib/email";
import { appUrl } from "@/lib/app-url";
import { hashToken, newToken, planUrl } from "@/lib/invites/token";
import { personLabel } from "./pseudonyms";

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

export async function runCheckInReminders(
  db: Db,
  opts: { now?: Date; send?: (email: Email) => Promise<void>; demo?: boolean } = {},
): Promise<ReminderTotals> {
  const now = opts.now ?? new Date();
  const send = opts.send ?? sendEmail;
  const totals: ReminderTotals = { plans: 0, emails: 0, failed: 0 };
  if (opts.demo ?? isDemo()) return totals;
  const today = isoDay(now);
  const due = await db.select({ id: devPlan.id }).from(devPlan).where(dueNow(today));

  for (const { id } of due) {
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
          })
          .from(devPlan)
          .where(and(eq(devPlan.id, id), dueNow(today)))
          .for("update");
        // Closed, rescheduled or already reminded since the list was read.
        if (!plan?.dueOn) return 0;
        const [who] = await tx
          .select({ name: person.name, email: person.email, label: personLabel, orgName: organization.name })
          .from(person)
          .innerJoin(organization, eq(organization.id, person.orgId))
          .where(and(eq(person.id, plan.personId), eq(person.orgId, plan.orgId)));
        if (!who) return 0;
        const practitioners = await tx
          .select({ email: user.email })
          .from(user)
          .where(
            and(
              eq(user.organizationId, plan.orgId),
              inArray(user.organizationRole, ["owner", "practitioner"]),
              or(isNull(user.isAnonymous), eq(user.isAnonymous, false)),
            ),
          );

        const emails: Email[] = [];
        const dashboardUrl = `${appUrl()}/dashboard/plans/${plan.id}`;
        for (const p of practitioners) {
          emails.push(practitionerCheckInEmail({ to: p.email, personName: who.label, planTitle: plan.title, dueOn: plan.dueOn, url: dashboardUrl }));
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
      if (sent) {
        totals.plans += 1;
        totals.emails += sent;
      }
    } catch (error) {
      totals.failed += 1;
      console.error("Check-in reminder failed", error instanceof Error ? error.message : error);
    }
  }
  return totals;
}
