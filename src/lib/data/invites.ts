/**
 * People invited to an assessment, and their private links.
 *
 * Anonymity rules kept here:
 * - Only a hash of each link's token is stored. Tokens exist only in the
 *   emails or the one-time list of links shown to the practitioner.
 * - Nothing returned to the practitioner says whether a particular person has
 *   answered: listInvites has no "used" field, and reminders report a count only.
 * - An ongoing survey sends no reminders by hand: with a few people on the
 *   list, even the count would say who has answered.
 */
import { and, asc, count, eq, gt, inArray, isNotNull, isNull, ne, notInArray, notLike, or, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { batches } from "@/db/batches";
import { answerBy, linkCutoff } from "@/lib/survey/ongoing";
import { pastPersonHash } from "./ongoing";
import { PAST_GROUP } from "./access-codes";
import { visibleResponses } from "./response-data";
import { assessment, invite } from "@/db/schema";
import { passesFloor } from "@/lib/privacy/floor";
import { mailbox, readRaterGroup } from "@/lib/feedback/groups";
import { type LanguageCode, toLanguage } from "@/lib/i18n/languages";
import type { ParsedPerson } from "@/lib/invites/parse";
import { hashToken, newToken } from "@/lib/invites/token";
import { offeredLanguages } from "./translations";

async function ownedAssessment(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select({
      id: assessment.id,
      status: assessment.status,
      name: assessment.name,
      closeAt: assessment.closeAt,
      kind: assessment.kind,
      ongoing: assessment.ongoing,
      subjectPersonId: assessment.subjectPersonId,
    })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  return row ?? null;
}

export type RefusedRater = { email: string; reason: "subject" | "group" };

/**
 * For 360 feedback: every rater needs one of the four rater groups, and the
 * person the 360 is about can't rate themselves here (their own view is
 * separate). The caller (addRaters in feedback.ts) passes the person's email,
 * so this file never reads the people list.
 */
function checkRaters(subjectEmail: string, people: ParsedPerson[]) {
  const ok: ParsedPerson[] = [];
  const refused: RefusedRater[] = [];
  for (const p of people) {
    const group = readRaterGroup(p.group);
    if (mailbox(p.email) === mailbox(subjectEmail)) refused.push({ email: p.email, reason: "subject" });
    else if (!group) refused.push({ email: p.email, reason: "group" });
    else ok.push({ ...p, group });
  }
  return { ok, refused };
}

export type AddResult =
  | { ok: false; reason: "not-found" | "closed" }
  | { ok: true; added: number; alreadyInvited: string[]; refused?: RefusedRater[] };

/** Add people. Emails already invited to this assessment are skipped and reported. */
export async function addInvites(
  db: Db,
  orgId: string,
  assessmentId: string,
  pasted: ParsedPerson[],
  /** Needed for a 360: the email of the person it is about. Without it, a 360 takes no one. */
  raters?: { subjectEmail: string },
): Promise<AddResult> {
  // One at a time per assessment, or two calls at once could both add the same person.
  return db.transaction((tx) => addLocked(tx as unknown as Db, orgId, assessmentId, pasted, raters));
}

async function addLocked(
  db: Db,
  orgId: string,
  assessmentId: string,
  pasted: ParsedPerson[],
  raters?: { subjectEmail: string },
): Promise<AddResult> {
  await db.select({ id: assessment.id }).from(assessment).where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId))).for("update");
  const a = await ownedAssessment(db, orgId, assessmentId);
  if (!a) return { ok: false, reason: "not-found" };
  if (a.status === "closed") return { ok: false, reason: "closed" };
  let people = pasted;
  let refused: RefusedRater[] | undefined;
  if (a.kind === "feedback_360") {
    if (!raters) return { ok: false, reason: "not-found" };
    ({ ok: people, refused } = checkRaters(raters.subjectEmail, pasted));
  }
  if (people.length === 0) return { ok: true, added: 0, alreadyInvited: [], ...(refused ? { refused } : {}) };

  const existing = new Set(
    (
      await db
        .select({ email: invite.email })
        .from(invite)
        .where(and(eq(invite.assessmentId, assessmentId), inArray(invite.email, people.map((p) => p.email))))
    ).map((r) => r.email),
  );
  // In an ongoing survey one person must never count twice, or one person could
  // fill a whole batch: compare mailboxes, and remember people whose address was deleted.
  if (a.ongoing) {
    const now = await db.select({ email: invite.email, hash: invite.tokenHash }).from(invite).where(eq(invite.assessmentId, assessmentId));
    const mailboxes = new Set(now.filter((i) => i.email).map((i) => mailbox(i.email)));
    const past = new Set(now.filter((i) => !i.email).map((i) => i.hash));
    for (const p of people) {
      if (mailboxes.has(mailbox(p.email)) || past.has(pastPersonHash(assessmentId, p.email))) existing.add(p.email);
      mailboxes.add(mailbox(p.email));
    }
  }
  const fresh = people.filter((p) => !existing.has(p.email));
  if (fresh.length) {
    // Each invite starts with the hash of a token nobody ever sees; a real
    // link is issued when the invitation is sent.
    for (const some of batches(fresh)) {
      await db.insert(invite).values(
        some.map((p) => ({
          assessmentId,
          email: p.email,
          groupTag: a.ongoing ? null : p.group,
          tokenHash: hashToken(newToken()),
        })),
      );
    }
  }
  return {
    ok: true,
    added: fresh.length,
    alreadyInvited: people.filter((p) => existing.has(p.email)).map((p) => p.email),
    ...(refused ? { refused } : {}),
  };
}

/** An ongoing survey's people leave the list when their link runs out, whether or not they answered. */
const stillListed = (ongoing: boolean) =>
  ongoing ? and(ne(invite.email, ""), or(isNull(invite.sentAt), gt(invite.sentAt, linkCutoff(new Date())))) : undefined;

/** The invite list as the practitioner sees it: no answered/not-answered status. */
export async function listInvites(db: Db, orgId: string, assessmentId: string) {
  const a = await ownedAssessment(db, orgId, assessmentId);
  if (!a) return null;
  return db
    .select({ id: invite.id, email: invite.email, group: invite.groupTag, sent: isNotNull(invite.sentAt).mapWith(Boolean) })
    .from(invite)
    // Rows emptied by the retention cleanup have no email left to show.
    .where(and(eq(invite.assessmentId, assessmentId), eq(invite.kind, "email"), ne(invite.email, ""), stillListed(a.ongoing)))
    .orderBy(asc(invite.email));
}

/** Remove someone who hasn't been sent a link yet. Returns false otherwise. */
export async function removeUnsentInvite(db: Db, orgId: string, assessmentId: string, inviteId: string) {
  const a = await ownedAssessment(db, orgId, assessmentId);
  if (!a) return false;
  const removed = await db
    .delete(invite)
    .where(and(eq(invite.id, inviteId), eq(invite.assessmentId, assessmentId), isNull(invite.sentAt)))
    .returning({ id: invite.id });
  return removed.length > 0;
}

/** `previousHash` puts the earlier link back when a reminder can't be sent. */
export type IssuedLink = { id: string; email: string; token: string; previousHash: string };

/** Where a run of reminders has got to: an order made from `seed`, the last place done, and when the run began (the database's clock). */
export type ReminderPlace = { seed: string; after: string; startedAt: string };
const placeOf = (seed: string) => sql<string>`encode(sha256((${seed} || ${invite.id}::text)::bytea), 'hex')`;

/** `also` is every other language people can choose, with the survey's name in it. */
export type IssueResult =
  | { ok: false; reason: "not-found" | "not-open" | "ongoing" | "too-late" }
  | { ok: true; assessmentName: string; language: LanguageCode; also: { language: LanguageCode; title: string }[]; ongoing: boolean; closeAt: Date | null; links: IssuedLink[]; /** Reminders sent a few at a time: the last place done. */ after?: string };

/**
 * Issue private links to everyone who hasn't been sent one yet, and mark
 * them sent. The tokens are returned once, for emailing or copying.
 */
export async function issueFirstLinks(
  db: Db,
  orgId: string,
  assessmentId: string,
  /** The daily job sends a few at a time and skips those that just failed. */
  some: { limit?: number; except?: string[] } = {},
): Promise<IssueResult> {
  const which = and(isNull(invite.sentAt), some.except?.length ? notInArray(invite.id, some.except) : undefined)!;
  return issueLinks(db, orgId, assessmentId, which, some.limit);
}

/**
 * Issue fresh links to everyone who was sent one but hasn't answered, for a
 * reminder. Their old links stop working; saved progress is kept, because it
 * belongs to the invite, not the link. Callers must only report a count.
 */
export async function issueReminderLinks(
  db: Db,
  orgId: string,
  assessmentId: string,
  /** A few at a time, carrying on from the last place. */
  some?: { limit: number; place: ReminderPlace },
): Promise<IssueResult> {
  if ((await ownedAssessment(db, orgId, assessmentId))?.ongoing) return { ok: false, reason: "ongoing" };
  return issueLinks(db, orgId, assessmentId, toRemind(some?.place), some?.limit, some && placeOf(some.place.seed));
}

const toRemind = (place?: ReminderPlace) =>
  and(
    isNotNull(invite.sentAt),
    eq(invite.used, false),
    // Nobody can be added to a run once it has begun: someone new could be picked out by the count.
    place && and(gt(placeOf(place.seed), place.after), sql`${invite.sentAt} <= ${place.startedAt}::timestamptz`),
  )!;
const emailInvite = (assessmentId: string) => and(eq(invite.assessmentId, assessmentId), eq(invite.kind, "email"), ne(invite.email, ""));

/** How many people a run of reminders still has to reach. */
export async function countRemindersLeft(db: Db, orgId: string, assessmentId: string, place: ReminderPlace): Promise<number> {
  if (!(await ownedAssessment(db, orgId, assessmentId))) return 0;
  return db.$count(invite, and(emailInvite(assessmentId), toRemind(place)));
}

/** How many people on the list haven't been sent a link. */
export async function countUnsent(db: Db, orgId: string, assessmentId: string): Promise<number> {
  if (!(await ownedAssessment(db, orgId, assessmentId))) return 0;
  return db.$count(invite, and(emailInvite(assessmentId), isNull(invite.sentAt)));
}

async function issueLinks(
  db: Db,
  orgId: string,
  assessmentId: string,
  which: ReturnType<typeof isNull>,
  limit?: number,
  /** The order to go in, with `limit`. */
  order?: SQL<string>,
): Promise<IssueResult> {
  return db.transaction(async (tx) => {
    const [a] = await tx
      .select({ status: assessment.status, name: assessment.name, language: assessment.language, ongoing: assessment.ongoing, closeAt: assessment.closeAt })
      .from(assessment)
      .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)))
      .for("update");
    if (!a) return { ok: false, reason: "not-found" } as const;
    if (a.status !== "open" || (a.closeAt && a.closeAt <= new Date())) return { ok: false, reason: "not-open" } as const;

    const found = tx
      .select({ id: invite.id, email: invite.email, previousHash: invite.tokenHash, place: order ?? sql<string>`''` })
      .from(invite)
      // Access codes are never emailed or re-issued: they have no email.
      .where(and(emailInvite(assessmentId), which))
      .orderBy(...(order ? [order] : []));
    const targets = await (limit ? found.limit(limit) : found);

    const also = (await offeredLanguages(tx as unknown as Db, assessmentId)).slice(1);
    const links: IssuedLink[] = [];
    for (const t of targets) {
      const token = newToken();
      const kept = await tx
        .update(invite)
        .set({ tokenHash: hashToken(token), sentAt: sql`coalesce(${invite.sentAt}, now())` })
        .where(eq(invite.id, t.id))
        .returning({ id: invite.id });
      // Taken off the list a moment ago: no email with a link that doesn't work.
      if (!kept.length) continue;
      links.push({ id: t.id, email: t.email, token, previousHash: t.previousHash });
    }
    const closeAt = a.ongoing ? answerBy(new Date(), a.closeAt) : a.closeAt;
    return { ok: true, assessmentName: a.name, language: toLanguage(a.language), also, ongoing: a.ongoing, closeAt, links, ...(order ? { after: targets.at(-1)?.place } : {}) } as const;
  });
}

/** Counts for the dashboard. Never which people have answered. */
export async function getInviteCounts(db: Db, orgId: string, assessmentId: string) {
  const a = await ownedAssessment(db, orgId, assessmentId);
  if (!a) return null;
  // Email invites only: access codes have their own counts (access-codes.ts).
  const [invited] = await db
    .select({ total: count(), sent: count(invite.sentAt) })
    .from(invite)
    .where(and(eq(invite.assessmentId, assessmentId), eq(invite.kind, "email"), stillListed(a.ongoing)));
  const [responses] = await db.select({ total: visibleResponses }).from(assessment).where(eq(assessment.id, assessmentId));
  return { invited: invited.total, sent: invited.sent, responses: responses.total };
}

/**
 * How many people (and access codes) each of these surveys has, and how many
 * have their link, for the next step beside each one on Home. Nothing about
 * who, or how many, answered.
 */
export async function inviteTotals(db: Db, orgId: string, assessmentIds: string[]): Promise<Map<string, { invited: number; sent: number }>> {
  if (!assessmentIds.length) return new Map();
  const rows = await db
    .select({
      id: invite.assessmentId,
      invited: count(),
      // A code is handed out on a card, so it counts as sent.
      sent: sql<number>`count(*) filter (where ${invite.sentAt} is not null or ${invite.kind} <> 'email')`.mapWith(Number),
    })
    .from(invite)
    .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
    .where(and(eq(assessment.orgId, orgId), inArray(invite.assessmentId, assessmentIds), notLike(invite.tokenHash, `${PAST_GROUP}%`)))
    .groupBy(invite.assessmentId);
  return new Map(rows.map(({ id, ...totals }) => [id, totals]));
}

/**
 * Groups with too few people invited (codes included) for their own results
 * ever to show, so the practitioner can merge them before sending. Drafts
 * only: once a survey is open, withdrawing unused codes leaves just the used
 * ones, and a count by group would say how many of a few people answered.
 */
export async function groupsTooSmall(db: Db, orgId: string, assessmentId: string): Promise<{ name: string; people: number }[]> {
  if ((await ownedAssessment(db, orgId, assessmentId))?.status !== "draft") return [];
  const groups = await db
    .select({ name: sql<string>`${invite.groupTag}`, people: count() })
    .from(invite)
    .where(and(eq(invite.assessmentId, assessmentId), isNotNull(invite.groupTag)))
    .groupBy(invite.groupTag)
    .orderBy(asc(invite.groupTag));
  return groups.filter((g) => !passesFloor(g.people));
}
