/**
 * Emailing survey links, a few at a time. Links are made just before their
 * emails go, so when a run is cut short (a time limit, a closed browser) the
 * rest still say "Not sent yet" and can be sent later. Used by the People page,
 * which calls again until nobody is left, and by the daily job.
 *
 * Callers may report counts, never who.
 */
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { invite } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { type Email, sendEmail, surveyEmail } from "@/lib/email";
import { hashToken, surveyUrl } from "@/lib/invites/token";
import { countRemindersLeft, countUnsent, type IssuedLink, issueFirstLinks, issueReminderLinks, type IssueResult, type ReminderPlace } from "./invites";

/** How many emails go at once. Mail services limit how many connections one sender may have. */
const AT_ONCE = 5;
/** Nobody reached in this many goes running: the mail service is down or has had enough, so stop. */
const GIVE_UP_AFTER = 2;

type Refused = Extract<IssueResult, { ok: false }>;
export type SendTotals = {
  ok: true;
  sent: number;
  failed: number;
  /** People still to go, not counting those that failed in this run. */
  left: number;
  /** Sending stopped early because emails kept failing. */
  stopped: boolean;
  /** For reminders: where the next run carries on. Sealed, because it would point to someone who hasn't answered. */
  next?: string;
};
type Options = {
  orgName: string;
  timeZone?: string;
  /** When to stop starting new emails (epoch ms). */
  stopAt: number;
  send?: (email: Email) => Promise<void>;
};

/** Send one small set of emails. Returns the links whose email didn't go. */
async function emailSome(issued: Extract<IssueResult, { ok: true }>, reminder: boolean, { orgName, timeZone, send = sendEmail }: Options): Promise<IssuedLink[]> {
  const failed: IssuedLink[] = [];
  await Promise.all(
    issued.links.map(async (link) => {
      try {
        await send(
          surveyEmail({
            to: link.email,
            url: surveyUrl(link.token),
            orgName,
            assessmentName: issued.assessmentName,
            closeAt: issued.closeAt,
            reminder,
            timeZone,
            language: issued.language,
            also: issued.also,
            ongoing: issued.ongoing,
          }),
        );
      } catch {
        // Not logged in detail: a mail error can repeat the address.
        console.error("Could not send a survey email");
        failed.push(link);
      }
    }),
  );
  return failed;
}

/** Only while the link that failed is still the one in place and unanswered: the email may have arrived after all. */
const stillUnanswered = (link: IssuedLink) => and(eq(invite.id, link.id), eq(invite.used, false), eq(invite.tokenHash, hashToken(link.token)));

/** Email a first link to everyone who hasn't had one. Anyone whose email fails goes back to "Not sent yet". */
export async function sendFirstLinks(db: Db, orgId: string, assessmentId: string, options: Options): Promise<SendTotals | Refused> {
  let sent = 0;
  let lost = 0;
  const failed: string[] = [];
  do {
    const issued = await issueFirstLinks(db, orgId, assessmentId, { limit: AT_ONCE, except: failed });
    if (!issued.ok) {
      // Closed while sending: say what went out.
      if (sent + failed.length) break;
      return issued;
    }
    if (!issued.links.length) break;
    const again = await emailSome(issued, false, options);
    sent += issued.links.length - again.length;
    lost = again.length === issued.links.length ? lost + 1 : 0;
    for (const link of again) {
      failed.push(link.id);
      await db.update(invite).set({ sentAt: null }).where(stillUnanswered(link));
    }
  } while (lost < GIVE_UP_AFTER && Date.now() < options.stopAt);
  const unsent = await countUnsent(db, orgId, assessmentId);
  return { ok: true, sent, failed: failed.length, left: Math.max(0, unsent - failed.length), stopped: lost >= GIVE_UP_AFTER };
}

/** How long the page has to carry on. A run calls again every few seconds, so an older place is someone trying it again. */
const CARRY_ON_FOR = 10 * 60_000;
const PLACE = "reminder-place";
const seal = (assessmentId: string, place: ReminderPlace) =>
  encryptSecret(JSON.stringify([PLACE, assessmentId, place.seed, place.after, place.startedAt, Date.now()]));
function unseal(assessmentId: string, sealed: string): ReminderPlace | null {
  const text = sealed.length < 1000 ? decryptSecret(sealed) : null;
  // The label comes first, so another sealed value is never read as a place.
  if (!text?.startsWith(`["${PLACE}",`)) return null;
  const [, id, seed, after, startedAt, sealedAt] = JSON.parse(text) as [string, string, string, string, string, number];
  return id === assessmentId && Date.now() - sealedAt < CARRY_ON_FOR ? { seed, after, startedAt } : null;
}

/**
 * Remind everyone who was sent a link and hasn't answered, in an order made
 * up afresh each time and known only here. `from` is `next` from the last
 * run. Anyone whose email fails keeps their earlier link.
 *
 * A saved `next` must not become a way to watch a few people: it stops
 * working after some minutes, and people sent their link after the run began
 * are never part of it.
 */
export async function sendReminders(db: Db, orgId: string, assessmentId: string, options: Options & { from?: string }): Promise<SendTotals | Refused> {
  let place: ReminderPlace;
  if (options.from) {
    const earlier = unseal(assessmentId, options.from);
    if (!earlier) return { ok: false, reason: "too-late" };
    place = earlier;
  } else {
    // The database's clock, which also stamps when links are sent.
    const [{ now }] = await db.execute<{ now: string }>(sql`select now()::text as now`);
    place = { seed: randomBytes(16).toString("hex"), after: "", startedAt: now };
  }
  let sent = 0;
  let failed = 0;
  let lost = 0;
  do {
    const issued = await issueReminderLinks(db, orgId, assessmentId, { limit: AT_ONCE, place });
    if (!issued.ok) {
      if (sent + failed) break;
      return issued;
    }
    if (!issued.links.length) break;
    place = { ...place, after: issued.after! };
    const again = await emailSome(issued, true, options);
    sent += issued.links.length - again.length;
    failed += again.length;
    lost = again.length === issued.links.length ? lost + 1 : 0;
    for (const link of again) await db.update(invite).set({ tokenHash: link.previousHash }).where(stillUnanswered(link));
  } while (lost < GIVE_UP_AFTER && Date.now() < options.stopAt);
  const left = await countRemindersLeft(db, orgId, assessmentId, place);
  return { ok: true, sent, failed, left, stopped: lost >= GIVE_UP_AFTER, ...(left ? { next: seal(assessmentId, place) } : {}) };
}
