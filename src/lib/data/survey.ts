/**
 * Looking up a private link for the public survey pages. Nothing here needs
 * or checks a practitioner session: the token itself is the permission.
 */
import type { PrivacySettings } from "@/lib/privacy/notice";
import { asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { answer, assessment, competency, draftAnswer, invite, item, organization, response } from "@/db/schema";
import { type Answers, cleanAnswers, missingRatings, type SurveyItem } from "@/lib/survey/answers";
import { hashToken, looksLikeToken } from "@/lib/invites/token";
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
      orgName: string;
      closeAt: Date | null;
      privacy: PrivacySettings;
      /** Whether the organization has an AI provider set up, so the notice can say so. */
      aiOn: boolean;
    };

export async function lookUpLink(db: Db, token: string, now = new Date()): Promise<LinkState> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const [row] = await db
    .select({
      inviteId: invite.id,
      used: invite.used,
      sentAt: invite.sentAt,
      assessmentId: assessment.id,
      assessmentName: assessment.name,
      status: assessment.status,
      closeAt: assessment.closeAt,
      orgName: organization.name,
      privacyContact: organization.privacyContact,
      privacyPolicyUrl: organization.privacyPolicyUrl,
      aiProvider: organization.aiProvider,
    })
    .from(invite)
    .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(eq(invite.tokenHash, hashToken(token)));

  if (!row || !row.sentAt || row.status === "draft") return { state: "invalid" };
  if (!isAcceptingAnswers(row, now)) return { state: "closed" };
  if (row.used) return { state: "used" };
  return {
    state: "open",
    inviteId: row.inviteId,
    assessmentId: row.assessmentId,
    assessmentName: row.assessmentName,
    orgName: row.orgName,
    closeAt: row.closeAt,
    privacy: { contact: row.privacyContact, policyUrl: row.privacyPolicyUrl },
    aiOn: Boolean(row.aiProvider),
  };
}

export type SurveySection = { name: string | null; items: SurveyItem[] };

/** The questions, in order, grouped by competency or theme. Open questions come last. */
export async function getSurveySections(db: Db, assessmentId: string): Promise<SurveySection[]> {
  const comps = await db
    .select({ id: competency.id, name: competency.name })
    .from(competency)
    .where(eq(competency.assessmentId, assessmentId))
    .orderBy(asc(competency.position));
  const items = await db
    .select({ id: item.id, type: item.type, text: item.text, allowDontKnow: item.allowDontKnow, competencyId: item.competencyId })
    .from(item)
    .where(eq(item.assessmentId, assessmentId))
    .orderBy(asc(item.position));

  const strip = ({ id, type, text, allowDontKnow }: (typeof items)[number]): SurveyItem => ({ id, type, text, allowDontKnow });
  const sections: SurveySection[] = comps
    .map((c) => ({ name: c.name, items: items.filter((i) => i.competencyId === c.id && i.type === "rating").map(strip) }))
    .filter((s) => s.items.length > 0);
  const open = items.filter((i) => i.type === "comment").map(strip);
  if (open.length) sections.push({ name: null, items: open });
  return sections;
}

/** Saved progress for an invite, in the shape the survey form uses. */
export async function getDraftAnswers(db: Db, inviteId: string): Promise<Answers> {
  const rows = await db.select().from(draftAnswer).where(eq(draftAnswer.inviteId, inviteId));
  return Object.fromEntries(rows.map((r) => [r.itemId, { rating: r.rating, dontKnow: r.dontKnow, comment: r.comment }]));
}

const allItems = (sections: SurveySection[]) => sections.flatMap((s) => s.items);

export type SaveProgressResult = "saved" | "invalid" | "closed" | "used";

/** Save in-progress answers against the invite. Replaces what was saved before. */
export async function saveProgress(db: Db, token: string, input: unknown): Promise<SaveProgressResult> {
  const link = await lookUpLink(db, token);
  if (link.state !== "open") return link.state;
  const answers = cleanAnswers(allItems(await getSurveySections(db, link.assessmentId)), input);
  await db.transaction(async (tx) => {
    await tx.delete(draftAnswer).where(eq(draftAnswer.inviteId, link.inviteId));
    if (answers.length) {
      await tx.insert(draftAnswer).values(answers.map((a) => ({ inviteId: link.inviteId, ...a })));
    }
  });
  return "saved";
}

export type SubmitResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "closed" | "used" }
  | { ok: false; reason: "missing"; missing: string[] };

/**
 * Submit a response. In one transaction: check the link can still be used,
 * copy the answers into a new response that has no link to the invite or
 * email (only the group, and the date without a time), delete the saved
 * progress, and mark the invite used. A link can submit only once.
 */
export async function submitResponse(db: Db, token: string, input: unknown, now = new Date()): Promise<SubmitResult> {
  if (!looksLikeToken(token)) return { ok: false, reason: "invalid" };
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        inviteId: invite.id,
        used: invite.used,
        sentAt: invite.sentAt,
        groupTag: invite.groupTag,
        assessmentId: assessment.id,
        status: assessment.status,
        closeAt: assessment.closeAt,
      })
      .from(invite)
      .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
      .where(eq(invite.tokenHash, hashToken(token)))
      .for("update", { of: invite });
    if (!row || !row.sentAt || row.status === "draft") return { ok: false, reason: "invalid" } as const;
    if (!isAcceptingAnswers(row, now)) return { ok: false, reason: "closed" } as const;
    if (row.used) return { ok: false, reason: "used" } as const;

    const items = allItems(await getSurveySections(tx as unknown as Db, row.assessmentId));
    const answers = cleanAnswers(items, input);
    const missing = missingRatings(items, answers);
    if (missing.length) return { ok: false, reason: "missing", missing: missing.map((m) => m.id) } as const;

    const [created] = await tx
      .insert(response)
      .values({ assessmentId: row.assessmentId, groupTag: row.groupTag, submittedOn: now.toISOString().slice(0, 10) })
      .returning({ id: response.id });
    if (answers.length) {
      await tx.insert(answer).values(answers.map((a) => ({ responseId: created.id, ...a })));
    }
    await tx.delete(draftAnswer).where(eq(draftAnswer.inviteId, row.inviteId));
    await tx.update(invite).set({ used: true }).where(eq(invite.id, row.inviteId));
    return { ok: true } as const;
  });
}
