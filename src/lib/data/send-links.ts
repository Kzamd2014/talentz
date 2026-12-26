/**
 * Emailing survey links, a few at a time. Links are made just before their
 * emails go, so when a run is cut short (a time limit, a closed browser) the
 * rest still say "Not sent yet" and can be sent later. Used by the People page,
 * which calls again until nobody is left, and by the daily job.
 *
 * Callers may report counts, never who.
 */
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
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

const seal = (assessmentId: string, place: ReminderPlace) => encryptSecret(JSON.stringify([assessmentId, place.seed, place.after]));
function unseal(assessmentId: string, sealed: string): ReminderPlace | null {
  const text = decryptSecret(sealed);
  if (!text) return null;
  const [id, seed, after] = JSON.parse(text) as [string, string, string];
  return id === assessmentId && typeof seed === "string" && typeof after === "string" ? { seed, after } : null;
}

/**
 * Remind everyone who was sent a link and hasn't answered, in an order made
 * up afresh each time and known only here. `from` is `next` from the last
 * run. Anyone whose email fails keeps their earlier link.
 */
export async function sendReminders(db: Db, orgId: string, assessmentId: string, options: Options & { from?: string }): Promise<SendTotals | Refused> {
  let place: ReminderPlace = { seed: randomBytes(16).toString("hex"), after: "" };
  if (options.from) {
    const earlier = unseal(assessmentId, options.from);
    if (!earlier) return { ok: false, reason: "not-found" };
    place = earlier;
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
  return { ok: true, sent, failed, left: await countRemindersLeft(db, orgId, assessmentId, place), stopped: lost >= GIVE_UP_AFTER, next: seal(assessmentId, place) };
}
