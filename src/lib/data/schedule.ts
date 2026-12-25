/**
 * Surveys that repeat by themselves. The schedule lives on the next round,
 * a draft made ahead of time, so the practitioner can see and change its
 * people and questions before it goes out. The daily job opens it on its
 * day, emails the links and makes the round after it.
 *
 * Who answered never matters here: the whole list is copied, and nothing
 * about the earlier round's use is read. Team surveys only, never an ongoing
 * survey (it already stays open) or a 360.
 */
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { activity, assessment, invite, item, organization, user } from "@/db/schema";
import { appUrl } from "@/lib/app-url";
import { isDemo } from "@/lib/demo";
import { addDays, isoDay } from "@/lib/dev-plans/check-ins";
import { type Email, scheduledRoundEmail, sendEmail, surveyEmail } from "@/lib/email";
import { hashToken, newToken, surveyUrl } from "@/lib/invites/token";
import { closesAt, nextOpening, NOTICE_DAYS, RETRY_DAYS, type ScheduleInput } from "@/lib/survey/schedule";
import { postTeamMessage } from "./channels";
import { issueFirstLinks } from "./invites";
import { copyRound } from "./reruns";

const asDb = (tx: unknown) => tx as Db;
const columns = (s: ScheduleInput) => ({
  opensOn: s.opensOn,
  repeatFrom: s.opensOn,
  repeatMonths: s.everyMonths,
  openDays: s.openDays,
  repeatPeople: s.samePeople,
});
const CLEARED = { opensOn: null, repeatFrom: null, repeatMonths: null, openDays: null, repeatPeople: null, scheduleNoticeFor: null };
const ofOrg = (orgId: string, id: string) => and(eq(assessment.orgId, orgId), eq(assessment.id, id));

/** The people a round emails. Access codes are handed out by hand, so a round never opens for those alone. */
const emailed = (id: string) => and(eq(invite.assessmentId, id), eq(invite.kind, "email"), ne(invite.email, ""));

/** Copy a round's people, with their groups, into a new draft. Links are new, and nothing says who answered. */
async function copyPeople(tx: Db, from: string, to: string) {
  const people = await tx
    .select({ email: invite.email, groupTag: invite.groupTag })
    .from(invite)
    .where(emailed(from))
    // By address: the order rows are stored in can depend on who answered.
    .orderBy(asc(invite.email));
  for (let i = 0; i < people.length; i += 1000) {
    await tx.insert(invite).values(people.slice(i, i + 1000).map((p) => ({ ...p, assessmentId: to, tokenHash: hashToken(newToken()) })));
  }
}

export type SaveScheduleResult = { ok: true; id: string } | { ok: false; reason: "not-found" | "not-possible" | "newer-round" | "still-open" };

/**
 * Set or change how a survey repeats. On a draft, that round itself opens by
 * itself. On a survey that has run, the next round is made now, ready to open.
 * `id` in the answer is the round that will open.
 */
export async function saveSchedule(db: Db, orgId: string, id: string, s: ScheduleInput): Promise<SaveScheduleResult> {
  return db.transaction(async (tx) => {
    // Locked, so two presses can't make two next rounds, and a draft can't open or become ongoing meanwhile.
    const [a] = await tx
      .select({ status: assessment.status, kind: assessment.kind, ongoing: assessment.ongoing, closeAt: assessment.closeAt, parentId: assessment.parentAssessmentId, channel: assessment.channelReminders, repeats: assessment.repeatPeople })
      .from(assessment)
      .where(ofOrg(orgId, id))
      .for("update");
    if (!a) return { ok: false, reason: "not-found" } as const;
    if (a.kind !== "survey" || a.ongoing) return { ok: false, reason: "not-possible" } as const;
    // Never two rounds open at once: it must open after the round before it closes.
    const [before] =
      a.status !== "draft"
        ? [a]
        : a.parentId
          ? await tx.select({ status: assessment.status, closeAt: assessment.closeAt }).from(assessment).where(ofOrg(orgId, a.parentId))
          : [];
    if (before?.status === "open" && before.closeAt && isoDay(before.closeAt) >= s.opensOn) return { ok: false, reason: "still-open" } as const;
    if (a.status === "draft") {
      await tx.update(assessment).set({ ...columns(s), scheduleNoticeFor: null }).where(eq(assessment.id, id));
      return { ok: true, id } as const;
    }
    const newer = await tx.select({ id: assessment.id }).from(assessment).where(eq(assessment.parentAssessmentId, id)).limit(1);
    if (newer.length) return { ok: false, reason: "newer-round" } as const;
    const made = await copyRound(asDb(tx), orgId, id);
    if (!made.ok) return { ok: false, reason: "not-found" } as const;
    await tx.update(assessment).set({ ...columns(s), channelReminders: a.channel }).where(eq(assessment.id, made.id));
    // Only people whose survey page said their address would be kept for the next round.
    // Anyone else was told it was for that survey alone, so the practitioner adds them again.
    if (s.samePeople && a.repeats) await copyPeople(asDb(tx), id, made.id);
    return { ok: true, id: made.id } as const;
  });
}

/**
 * Stop repeating. The round stays, as an ordinary draft. A list copied from an
 * earlier round is removed, so addresses aren't kept for a survey nobody plans
 * to send; one typed in for a first round stays.
 */
export async function stopSchedule(db: Db, orgId: string, id: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [stopped] = await tx
      .update(assessment)
      .set(CLEARED)
      .where(and(ofOrg(orgId, id), eq(assessment.status, "draft"), isNotNull(assessment.opensOn)))
      .returning({ parentId: assessment.parentAssessmentId });
    if (!stopped) return false;
    if (stopped.parentId) await tx.delete(invite).where(and(eq(invite.assessmentId, id), eq(invite.kind, "email")));
    return true;
  });
}

/** The latest round made from this one, if any, for the link on its Overview. */
export async function nextRound(db: Db, orgId: string, id: string) {
  const [row] = await db
    .select({ id: assessment.id, round: assessment.round, status: assessment.status, opensOn: assessment.opensOn })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.parentAssessmentId, id)))
    .orderBy(desc(assessment.createdAt))
    .limit(1);
  return row ?? null;
}

export type ScheduleTotals = { opened: number; emails: number; failed: number; notices: number };
type RunOptions = { now?: Date; send?: (email: Email) => Promise<void>; demo?: boolean; /** Stop starting new work after this many ms. */ budget?: number; /** Only this organization, for tests. */ orgId?: string };

const BATCH = 5;

/** The daily job. Safe to run any number of times a day. Off in the demo, which sends no email. */
export async function runScheduledSurveys(db: Db, opts: RunOptions = {}): Promise<ScheduleTotals> {
  const totals: ScheduleTotals = { opened: 0, emails: 0, failed: 0, notices: 0 };
  if (opts.demo ?? isDemo()) return totals;
  const today = isoDay(opts.now ?? new Date());
  const send = opts.send ?? sendEmail;
  const mine = opts.orgId ? eq(assessment.orgId, opts.orgId) : undefined;
  const stopAt = Date.now() + (opts.budget ?? Infinity);

  const due = await db
    .select({ id: assessment.id, orgId: assessment.orgId })
    .from(assessment)
    .where(and(mine, eq(assessment.status, "draft"), lte(assessment.opensOn, today)));
  for (const { id, orgId } of due) {
    if (Date.now() > stopAt) break;
    try {
      if (!(await openRound(db, id, today))) continue;
      totals.opened++;
      // Slack or Teams, if this round has channel messages on. Never stops the survey.
      await postTeamMessage(db, orgId, id, "opening");
    } catch (error) {
      totals.failed++;
      console.error("A scheduled survey could not be opened", error instanceof Error ? error.message : error);
    }
  }

  // Links for rounds just opened, and for a day or two any that couldn't be sent.
  const sending = await db
    .select({ id: assessment.id, orgId: assessment.orgId, orgName: organization.name })
    .from(assessment)
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(and(mine, eq(assessment.status, "open"), isNotNull(assessment.repeatMonths), lte(assessment.openedOn, today), gte(assessment.openedOn, addDays(today, -RETRY_DAYS))));
  for (const round of sending) {
    try {
      const { sent, failed } = await sendLinks(db, round, send, stopAt);
      totals.emails += sent;
      totals.failed += failed;
    } catch (error) {
      totals.failed++;
      console.error("Scheduled survey links could not be sent", error instanceof Error ? error.message : error);
    }
  }

  totals.notices = await sendNotices(db, today, send, stopAt, mine);
  return totals;
}

/** Open one round if it is still due and has people and questions, and make the round after it. */
async function openRound(db: Db, id: string, today: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [a] = await tx
      .select({
        orgId: assessment.orgId,
        name: assessment.name,
        opensOn: assessment.opensOn,
        repeatFrom: assessment.repeatFrom,
        channel: assessment.channelReminders,
        repeatMonths: assessment.repeatMonths,
        openDays: assessment.openDays,
        repeatPeople: assessment.repeatPeople,
      })
      .from(assessment)
      .where(and(eq(assessment.id, id), eq(assessment.status, "draft"), lte(assessment.opensOn, today)))
      .for("update");
    // Rescheduled, stopped or opened since the list was read.
    if (!a?.opensOn || !a.repeatMonths || !a.openDays) return false;
    const [{ people }] = await tx.select({ people: count() }).from(invite).where(emailed(id));
    const [{ items }] = await tx.select({ items: count() }).from(item).where(eq(item.assessmentId, id));
    // Nobody to ask yet: it waits as a draft and opens the day after people are added.
    if (!people || !items) return false;
    await tx
      .update(assessment)
      .set({ status: "open", openedOn: today, opensOn: null, scheduleNoticeFor: null, closeAt: closesAt(today, a.openDays) })
      .where(eq(assessment.id, id));
    const next = await copyRound(asDb(tx), a.orgId, id);
    if (!next.ok) throw new Error("The next round could not be made.");
    await tx
      .update(assessment)
      .set({
        opensOn: nextOpening(a.repeatFrom ?? a.opensOn, a.repeatMonths, addDays(today, a.openDays)),
        repeatFrom: a.repeatFrom ?? a.opensOn,
        repeatMonths: a.repeatMonths,
        openDays: a.openDays,
        repeatPeople: a.repeatPeople,
        channelReminders: a.channel,
      })
      .where(eq(assessment.id, next.id));
    if (a.repeatPeople) await copyPeople(asDb(tx), id, next.id);
    await tx.insert(activity).values({ organizationId: a.orgId, userId: null, actorEmail: "Talentz", action: "assessment_opened", subject: a.name });
    return true;
  });
}

/** Email a round's unsent links, a few at a time, so a run cut short leaves the rest unsent rather than lost. */
async function sendLinks(db: Db, round: { id: string; orgId: string; orgName: string }, send: (email: Email) => Promise<void>, stopAt: number) {
  let sent = 0;
  const failed: string[] = [];
  while (Date.now() < stopAt) {
    const issued = await issueFirstLinks(db, round.orgId, round.id, { limit: BATCH, except: failed });
    if (!issued.ok || !issued.links.length) break;
    const again: { id: string; token: string }[] = [];
    await Promise.all(
      issued.links.map(async (link) => {
        try {
          await send(
            surveyEmail({
              to: link.email,
              url: surveyUrl(link.token),
              orgName: round.orgName,
              assessmentName: issued.assessmentName,
              closeAt: issued.closeAt,
              language: issued.language,
              also: issued.also,
              reminder: false,
            }),
          );
          sent++;
        } catch {
          // Not logged in detail: a mail error can repeat the address.
          console.error("Could not send a scheduled survey email");
          failed.push(link.id);
          again.push(link);
        }
      }),
    );
    // Back to "not sent yet", for tomorrow's run or for sending by hand, straight away in case this run is cut short.
    // Not if the email arrived after all and was answered ("not sent" would then give that person away),
    // or if a reminder has replaced the link meanwhile.
    for (const l of again) {
      await db
        .update(invite)
        .set({ sentAt: null })
        .where(and(eq(invite.id, l.id), eq(invite.used, false), eq(invite.tokenHash, hashToken(l.token))));
    }
  }
  if (sent) {
    const [a] = await db.select({ name: assessment.name }).from(assessment).where(eq(assessment.id, round.id));
    await db.insert(activity).values({ organizationId: round.orgId, userId: null, actorEmail: "Talentz", action: "invitations_sent", subject: a?.name ?? null });
  }
  return { sent, failed: failed.length };
}

/** A week before a round opens, tell the practitioners, so they can take people off the list or add them. Once per opening day. */
async function sendNotices(db: Db, today: string, send: (email: Email) => Promise<void>, stopAt: number, mine?: SQL): Promise<number> {
  let sent = 0;
  const soon = and(
    mine,
    eq(assessment.status, "draft"),
    lte(assessment.opensOn, addDays(today, NOTICE_DAYS)),
    or(isNull(assessment.scheduleNoticeFor), sql`${assessment.scheduleNoticeFor} <> ${assessment.opensOn}`),
  );
  const rounds = await db.select({ id: assessment.id }).from(assessment).where(soon);
  for (const { id } of rounds) {
    if (Date.now() > stopAt) break;
    try {
      // Claimed first: a mail problem may lose a notice, but nobody gets it every day.
      const [a] = await db
        .update(assessment)
        .set({ scheduleNoticeFor: sql`${assessment.opensOn}` })
        .where(and(eq(assessment.id, id), soon))
        .returning({ orgId: assessment.orgId, name: assessment.name, opensOn: assessment.opensOn });
      if (!a?.opensOn) continue;
      const [{ people }] = await db.select({ people: count() }).from(invite).where(emailed(id));
      const to = await db
        .select({ email: user.email })
        .from(user)
        .where(and(eq(user.organizationId, a.orgId), inArray(user.organizationRole, ["owner", "practitioner"]), or(isNull(user.isAnonymous), eq(user.isAnonymous, false))));
      for (const { email } of to) {
        await send(scheduledRoundEmail({ to: email, name: a.name, opensOn: a.opensOn, late: a.opensOn <= today, people, url: `${appUrl()}/dashboard/assessments/${id}/people` }));
        sent++;
      }
    } catch (error) {
      console.error("A scheduled survey notice failed", error instanceof Error ? error.message : error);
    }
  }
  return sent;
}
