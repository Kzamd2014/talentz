/**
 * Looking up a private link for the public survey pages. Nothing here needs
 * or checks a practitioner session: the token itself is the permission.
 */
import type { PrivacySettings } from "@/lib/privacy/notice";
import { and, asc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { answer, assessment, competency, draftAnswer, invite, item, organization, response } from "@/db/schema";
import { type Answers, cleanAnswers, missingAnswers, type SurveyItem } from "@/lib/survey/answers";
import { type LanguageCode, toLanguage } from "@/lib/i18n/languages";
import { answerBy, linkExpired, quarterOf } from "@/lib/survey/ongoing";
import { linkHash } from "@/lib/invites/code";
import { isAcceptingAnswers } from "./assessments";

export type LinkState =
  | { state: "invalid" }
  | { state: "closed" }
  | { state: "used" }
  | {
      state: "open";
      inviteId: string;
      assessmentId: string;
      assessmentName: string;
      /** The language the questions are written in. */
      language: LanguageCode;
      orgName: string;
      /** The last moment this person can answer: for an ongoing survey, when their link runs out. */
      closeAt: Date | null;
      /** It stays open as people come and go, so answers and addresses are handled differently. */
      ongoing: boolean;
      /** It repeats with the same people, so their addresses are kept for the next round. */
      repeats: boolean;
      privacy: PrivacySettings;
      /** Whether the organization has an AI provider set up, so the notice can say so. */
      aiOn: boolean;
      /** "feedback_360" for a 360 rater: the page asks feedback.ts for the person's first name. */
      kind: "survey" | "feedback_360";
      /**
       * An access code rather than an emailed link. Nothing is saved part way
       * for a code: the practitioner had every code in their hands, so
       * saved answers could be read by whoever kept a list of who got which.
       */
      viaCode: boolean;
    };

export async function lookUpLink(db: Db, token: string, now = new Date()): Promise<LinkState> {
  // A private link's token, or an access code typed or scanned from a card.
  const hash = linkHash(token);
  if (!hash) return { state: "invalid" };
  const [row] = await db
    .select({
      inviteId: invite.id,
      used: invite.used,
      sentAt: invite.sentAt,
      assessmentId: assessment.id,
      assessmentName: assessment.name,
      language: assessment.language,
      status: assessment.status,
      closeAt: assessment.closeAt,
      orgName: organization.name,
      privacyContact: organization.privacyContact,
      privacyPolicyUrl: organization.privacyPolicyUrl,
      aiProvider: organization.aiProvider,
      kind: assessment.kind,
      inviteKind: invite.kind,
      ongoing: assessment.ongoing,
      repeats: assessment.repeatPeople,
    })
    .from(invite)
    .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(eq(invite.tokenHash, hash));

  if (!row || !row.sentAt || row.status === "draft") return { state: "invalid" };
  if (!isAcceptingAnswers(row, now)) return { state: "closed" };
  // An ongoing survey never closes for the person, so their link runs out instead.
  if (row.ongoing && linkExpired(row.sentAt, now)) return { state: "closed" };
  if (row.used) return { state: "used" };
  return {
    state: "open",
    inviteId: row.inviteId,
    assessmentId: row.assessmentId,
    assessmentName: row.assessmentName,
    language: toLanguage(row.language),
    orgName: row.orgName,
    closeAt: row.ongoing ? answerBy(row.sentAt, row.closeAt) : row.closeAt,
    ongoing: row.ongoing,
    repeats: row.repeats === true,
    privacy: { contact: row.privacyContact, policyUrl: row.privacyPolicyUrl },
    // Comments in an ongoing survey are never sent to an AI service.
    aiOn: Boolean(row.aiProvider) && !row.ongoing,
    kind: row.kind,
    viaCode: row.inviteKind === "code",
  };
}

/** `id` is the competency's. Recommend and choice questions (`more`), then the open questions, come last, with neither an id nor a name. */
export type SurveySection = { id: string | null; name: string | null; items: SurveyItem[]; more?: true };

/** The questions, in order, grouped by competency or theme. Open questions come last. */
export async function getSurveySections(db: Db, assessmentId: string): Promise<SurveySection[]> {
  const comps = await db
    .select({ id: competency.id, name: competency.name })
    .from(competency)
    .where(eq(competency.assessmentId, assessmentId))
    .orderBy(asc(competency.position));
  const items = await db
    .select({ id: item.id, type: item.type, text: item.text, allowDontKnow: item.allowDontKnow, options: item.options, competencyId: item.competencyId })
    .from(item)
    .where(eq(item.assessmentId, assessmentId))
    .orderBy(asc(item.position));

  const strip = ({ id, type, text, allowDontKnow, options }: (typeof items)[number]): SurveyItem => ({ id, type, text, allowDontKnow, ...(options ? { options } : {}) });
  const sections: SurveySection[] = comps
    .map((c) => ({ id: c.id, name: c.name, items: items.filter((i) => i.competencyId === c.id && i.type === "rating").map(strip) }))
    .filter((s) => s.items.length > 0);
  const more = items.filter((i) => i.type === "recommend" || i.type === "choice").map(strip);
  if (more.length) sections.push({ id: null, name: null, items: more, more: true });
  const open = items.filter((i) => i.type === "comment").map(strip);
  if (open.length) sections.push({ id: null, name: null, items: open });
  return sections;
}

/** Saved progress for an invite, in the shape the survey form uses. */
export async function getDraftAnswers(db: Db, inviteId: string): Promise<Answers> {
  const rows = await db.select().from(draftAnswer).where(eq(draftAnswer.inviteId, inviteId));
  return Object.fromEntries(rows.map((r) => [r.itemId, { rating: r.rating, dontKnow: r.dontKnow, comment: r.comment, ...(r.choice === null ? {} : { choice: r.choice }) }]));
}

const allItems = (sections: SurveySection[]) => sections.flatMap((s) => s.items);

export type SaveProgressResult = "saved" | "invalid" | "closed" | "used" | "code";

/** Save in-progress answers against the invite. Replaces what was saved before. */
export async function saveProgress(db: Db, token: string, input: unknown): Promise<SaveProgressResult> {
  const link = await lookUpLink(db, token);
  if (link.state !== "open") return link.state;
  // Never for an access code (see viaCode).
  if (link.viaCode) return "code";
  const answers = cleanAnswers(allItems(await getSurveySections(db, link.assessmentId)), input);
  await db.transaction(async (tx) => {
    await tx.delete(draftAnswer).where(eq(draftAnswer.inviteId, link.inviteId));
    if (answers.length) {
      await tx.insert(draftAnswer).values(answers.map((a) => ({ inviteId: link.inviteId, ...a })));
    }
  });
  return "saved";
}

/**
 * How many earlier responses (and used invites) a new one is hidden among. In
 * a survey with groups that is nearly always everyone it could be mistaken
 * for; only a group with more people than this on one day is sampled. Far
 * above the floor, and small enough that a survey for thousands stays quick.
 */
export const HIDE_AMONG = 100;

/**
 * Mark the invite used and hide which response came with it.
 *
 * Postgres tags each row with the transaction that wrote it (xmin) and keeps
 * rows roughly in the order written, so a new response could be matched to the
 * invite marked used with it. So this same transaction also rewrites the rows
 * the new ones could be mistaken for: used invites in the same group, and
 * responses with the same group and date, with their answers, in random order.
 * They then all carry the same tag and no order. Responses in another group or
 * from another day never needed hiding: those columns already tell them apart.
 *
 * With more than HIDE_AMONG to choose from, that many are picked at random
 * each time. The new one is then equally likely to be any of those written
 * together. Rewriting every row each time took seconds per person in a survey
 * for thousands, one person at a time.
 *
 * Database history and backups are not covered (docs/architecture.md). The
 * caller holds the assessment lock, so two submissions can't rewrite at once.
 */
async function hideSubmission(tx: Db, inviteId: string, created: { id: string; assessmentId: string; groupTag: string | null; submittedOn: string }, inviteGroup: string | null) {
  const sameGroup = (column: typeof invite.groupTag | typeof response.groupTag, group: string | null) => (group === null ? isNull(column) : eq(column, group));
  // One statement for the new invite and the others, so nothing marks which was new.
  const usedInvites = tx
    .select({ id: invite.id })
    .from(invite)
    .where(and(eq(invite.assessmentId, created.assessmentId), eq(invite.used, true), sameGroup(invite.groupTag, inviteGroup)))
    .orderBy(sql`gen_random_uuid()`)
    .limit(HIDE_AMONG);
  await tx.update(invite).set({ used: true }).where(or(eq(invite.id, inviteId), inArray(invite.id, usedInvites)));

  const others = await tx
    .select({ id: response.id })
    .from(response)
    .where(
      and(
        eq(response.assessmentId, created.assessmentId),
        eq(response.submittedOn, created.submittedOn),
        sameGroup(response.groupTag, created.groupTag),
        ne(response.id, created.id),
      ),
    )
    .orderBy(sql`gen_random_uuid()`)
    .limit(HIDE_AMONG);
  const ids = [created.id, ...others.map((o) => o.id)];
  // Taken out, then put back in random order. They pass through as one value
  // each: thousands of separate ones took ten times as long.
  const [{ rows: answers }] = await tx.execute<{ rows: string }>(
    sql`with gone as (delete from ${answer} where ${inArray(answer.responseId, ids)} returning *) select coalesce(json_agg(gone), '[]')::text as rows from gone`,
  );
  const [{ rows: responses }] = await tx.execute<{ rows: string }>(
    sql`with gone as (delete from ${response} where ${inArray(response.id, ids)} returning *) select coalesce(json_agg(gone), '[]')::text as rows from gone`,
  );
  await tx.execute(sql`insert into ${response} select * from json_populate_recordset(null::${response}, ${responses}::text::json) order by gen_random_uuid()`);
  await tx.execute(sql`insert into ${answer} select * from json_populate_recordset(null::${answer}, ${answers}::text::json) order by gen_random_uuid()`);
}

export type SubmitResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "closed" | "used" }
  | { ok: false; reason: "missing"; missing: string[] };

/**
 * Submit a response. In one transaction: check the link can still be used,
 * copy the answers into a new response that has no link to the invite or
 * email (only the group, and the date without a time), delete the saved
 * progress, mark the invite used and hide which response was the new one
 * (hideSubmission). A link can submit only once.
 */
export async function submitResponse(db: Db, token: string, input: unknown, now = new Date()): Promise<SubmitResult> {
  const hash = linkHash(token);
  if (!hash) return { ok: false, reason: "invalid" };
  return db.transaction(async (tx) => {
    // One submission per assessment at a time. Same lock order as issuing links.
    await tx
      .select({ id: assessment.id })
      .from(assessment)
      .innerJoin(invite, eq(invite.assessmentId, assessment.id))
      .where(eq(invite.tokenHash, hash))
      .for("no key update", { of: assessment });
    const [row] = await tx
      .select({
        inviteId: invite.id,
        used: invite.used,
        sentAt: invite.sentAt,
        groupTag: invite.groupTag,
        assessmentId: assessment.id,
        status: assessment.status,
        closeAt: assessment.closeAt,
        ongoing: assessment.ongoing,
      })
      .from(invite)
      .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
      .where(eq(invite.tokenHash, hash))
      .for("update", { of: invite });
    if (!row || !row.sentAt || row.status === "draft") return { ok: false, reason: "invalid" } as const;
    if (!isAcceptingAnswers(row, now)) return { ok: false, reason: "closed" } as const;
    if (row.ongoing && linkExpired(row.sentAt, now)) return { ok: false, reason: "closed" } as const;
    if (row.used) return { ok: false, reason: "used" } as const;

    const items = allItems(await getSurveySections(tx as unknown as Db, row.assessmentId));
    const answers = cleanAnswers(items, input);
    const missing = missingAnswers(items, answers);
    if (missing.length) return { ok: false, reason: "missing", missing: missing.map((m) => m.id) } as const;

    const [created] = await tx
      .insert(response)
      .values({
        assessmentId: row.assessmentId,
        // An ongoing survey keeps no group and only the quarter, so few people never stand out.
        groupTag: row.ongoing ? null : row.groupTag,
        submittedOn: row.ongoing ? quarterOf(now) : now.toISOString().slice(0, 10),
      })
      .returning();
    if (answers.length) {
      await tx.insert(answer).values(answers.map((a) => ({ responseId: created.id, ...a })));
    }
    await tx.delete(draftAnswer).where(eq(draftAnswer.inviteId, row.inviteId));
    await hideSubmission(tx as unknown as Db, row.inviteId, created, row.groupTag);
    return { ok: true } as const;
  });
}
