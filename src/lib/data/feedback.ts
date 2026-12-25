/**
 * 360 feedback setup (Release 4, task 3). A 360 is an assessment about one
 * person on the people list (`assessment.kind = feedback_360`), so the
 * invite, link, reminder and close machinery is reused, with raters' groups
 * (manager, peer, direct report, other) as group tags.
 *
 * Privacy rules kept here:
 * - Raters are invites like any respondent: no account, a private link, and
 *   nothing links an invite to a response. No query here joins an invite to
 *   the person or to a response.
 * - The person can't be a rater on their own 360 (addInvites checks it).
 * - The person's own page (/f/[token]) uses a separate link, stored hashed.
 *   It shows only the suggestions they made, never who was invited.
 * - Rater suggestions are deleted when the 360 closes.
 * - Every function takes the organization id from the session (or finds it
 *   from the person's link) and touches only that organization's rows.
 */
import { and, asc, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, invite, organization, person, raterSuggestion, selfRating, template } from "@/db/schema";
import { firstName, mailbox, personalize, type RaterGroup, readRaterGroup } from "@/lib/feedback/groups";
import { type Answers, cleanAnswers, missingRatings } from "@/lib/survey/answers";
import type { ParsedPerson } from "@/lib/invites/parse";
import { hashToken, looksLikeToken, newToken } from "@/lib/invites/token";
import { createAssessment } from "./builder";
import { type AddResult, addInvites } from "./invites";
import { personLabel } from "./pseudonyms";
import { getSurveySections, type SurveySection } from "./survey";

export const MAX_SUGGESTIONS = 30;

/** Competency sets a 360 can use: bundled 360 sets and the organization's own. */
export async function list360Templates(db: Db, orgId: string) {
  return db
    .select({ id: template.id, name: template.name, description: template.description, own: sql<boolean>`${template.orgId} is not null` })
    .from(template)
    .where(
      and(
        eq(template.kind, "competency"),
        or(isNull(template.orgId), eq(template.orgId, orgId)),
        sql`${template.content}->>'audience' = '360'`,
      ),
    )
    .orderBy(asc(template.name));
}

export type Start360Result = { ok: true; id: string } | { ok: false; reason: "no-person" | "no-template" };

/**
 * Start a 360 (a draft) for someone on the people list. Its name carries the
 * person's code, never their name: assessment names go into the activity
 * record and lists for good, and pseudonymous mode may be turned on later.
 * Pages show the person's name (or code) beside it from the people list.
 */
export async function start360(db: Db, orgId: string, input: { personId: string; templateId: string }): Promise<Start360Result> {
  const [who] = await db
    .select({ code: person.code })
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .where(and(eq(person.id, input.personId), eq(person.orgId, orgId)));
  if (!who) return { ok: false, reason: "no-person" };
  const id = await createAssessment(db, orgId, input.templateId, `360 feedback ${who.code}`, { subjectPersonId: input.personId });
  return id ? { ok: true, id } : { ok: false, reason: "no-template" };
}

export type Feedback360Summary = { id: string; name: string; status: "draft" | "open" | "closed"; person: string; personId: string; raters: number; createdAt: Date };

/** The organization's 360s, newest first. Rater counts only, never who answered. */
export async function list360s(db: Db, orgId: string): Promise<Feedback360Summary[]> {
  return db
    .select({
      id: assessment.id,
      name: assessment.name,
      status: assessment.status,
      person: personLabel,
      personId: person.id,
      raters: sql<number>`(select count(*) from "invite" i where i."assessment_id" = "assessment"."id")`.mapWith(Number),
      createdAt: assessment.createdAt,
    })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "feedback_360")))
    .orderBy(desc(assessment.createdAt));
}

export type Feedback360 = {
  id: string;
  person: { id: string; label: string };
  /** When the person's own link was last sent, or null. */
  linkSentAt: Date | null;
  /** How many raters are in each group. Counts of invites, never of answers. */
  groups: Record<RaterGroup, number>;
};

/** One 360's setup, or null when it isn't a 360 in this organization. */
export async function get360(db: Db, orgId: string, assessmentId: string): Promise<Feedback360 | null> {
  const [row] = await db
    .select({ id: assessment.id, personId: person.id, label: personLabel, linkSentAt: assessment.subjectLinkSentAt })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  if (!row) return null;
  const counts = await db
    .select({ group: invite.groupTag, n: count() })
    .from(invite)
    .where(eq(invite.assessmentId, assessmentId))
    .groupBy(invite.groupTag);
  const groups: Record<RaterGroup, number> = { manager: 0, peer: 0, direct_report: 0, other: 0 };
  for (const c of counts) {
    const g = readRaterGroup(c.group);
    if (g) groups[g] += c.n;
  }
  return { id: row.id, person: { id: row.personId, label: row.label }, linkSentAt: row.linkSentAt, groups };
}

/** The email of the person a 360 is about, read on its own (no join to any invite). */
async function subjectEmail(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select({ email: person.email })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  return row?.email ?? null;
}

/** Add raters to a 360. Each needs a rater group; the person themselves is refused. */
export async function addRaters(db: Db, orgId: string, assessmentId: string, people: ParsedPerson[]): Promise<AddResult> {
  const email = await subjectEmail(db, orgId, assessmentId);
  if (!email) return { ok: false, reason: "not-found" };
  return addInvites(db, orgId, assessmentId, people, { subjectEmail: email });
}

export type SubjectLink = { ok: true; token: string; email: string; name: string; code: string; orgName: string } | { ok: false; reason: "not-found" | "closed" };

/**
 * Make a new private link for the person's own 360 page. Replaces any earlier
 * link. The token is returned once, for emailing.
 */
export async function issueSubjectLink(db: Db, orgId: string, assessmentId: string, now = new Date()): Promise<SubjectLink> {
  const [row] = await db
    .select({ status: assessment.status, email: person.email, name: person.name, code: person.code, orgName: organization.name })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  if (!row) return { ok: false, reason: "not-found" };
  if (row.status === "closed") return { ok: false, reason: "closed" };
  const token = newToken();
  await db.update(assessment).set({ subjectLinkHash: hashToken(token), subjectLinkSentAt: now }).where(eq(assessment.id, assessmentId));
  return { ok: true, token, email: row.email, name: row.name, code: row.code, orgName: row.orgName };
}

export type SubjectPage =
  | { state: "invalid" }
  | {
      state: "ok";
      assessmentId: string;
      orgId: string;
      orgName: string;
      personName: string;
      status: "draft" | "open" | "closed";
      closeAt: Date | null;
      /** When the person last sent their own ratings, or null. */
      selfRatedAt: Date | null;
      /** The suggestions this person made. Never who was invited. */
      suggestions: { email: string; group: RaterGroup }[];
    };

/** What the person's own 360 page shows. An unknown or malformed link gets "invalid", nothing more. */
export async function getSubjectPage(db: Db, token: string): Promise<SubjectPage> {
  if (!looksLikeToken(token)) return { state: "invalid" };
  const [row] = await db
    .select({
      id: assessment.id,
      orgId: assessment.orgId,
      status: assessment.status,
      closeAt: assessment.closeAt,
      orgName: organization.name,
      personName: person.name,
      selfRatedAt: assessment.selfRatedAt,
    })
    .from(assessment)
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, assessment.orgId)))
    .where(and(eq(assessment.subjectLinkHash, hashToken(token)), eq(assessment.kind, "feedback_360")));
  if (!row) return { state: "invalid" };
  const suggestions = await db
    .select({ email: raterSuggestion.email, group: raterSuggestion.groupTag })
    .from(raterSuggestion)
    .where(eq(raterSuggestion.assessmentId, row.id))
    .orderBy(asc(raterSuggestion.createdAt), asc(raterSuggestion.email));
  return {
    state: "ok",
    assessmentId: row.id,
    orgId: row.orgId,
    orgName: row.orgName,
    personName: row.personName,
    status: row.status,
    closeAt: row.closeAt,
    selfRatedAt: row.selfRatedAt,
    suggestions: suggestions.flatMap((s) => {
      const group = readRaterGroup(s.group);
      return group ? [{ email: s.email, group }] : [];
    }),
  };
}

export type SuggestResult = "ok" | "invalid" | "closed" | "self" | "too-many";

/**
 * The person suggests a rater. The answer is the same whether or not the
 * practitioner already invited that email, so the page never shows who was invited.
 */
export async function suggestRater(db: Db, token: string, input: { email: string; group: RaterGroup }): Promise<SuggestResult> {
  const page = await getSubjectPage(db, token);
  if (page.state !== "ok") return "invalid";
  const finished = page.status === "closed" || (page.closeAt !== null && page.closeAt <= new Date());
  if (finished) return "closed";
  const [me] = await db
    .select({ email: person.email })
    .from(assessment)
    .innerJoin(person, eq(person.id, assessment.subjectPersonId))
    .where(eq(assessment.id, page.assessmentId));
  if (me && mailbox(me.email) === mailbox(input.email)) return "self";
  if (page.suggestions.length >= MAX_SUGGESTIONS) return "too-many";
  await db
    .insert(raterSuggestion)
    .values({ assessmentId: page.assessmentId, email: input.email, groupTag: input.group })
    .onConflictDoNothing();
  return "ok";
}

/** `known` is true when the address belongs to someone on the organization's people list. */
export type PendingSuggestion = { id: string; email: string; group: RaterGroup; known: boolean };

/**
 * Suggestions waiting for a practitioner's decision, each marked by whether
 * the address is on the people list: the person could suggest addresses they
 * control, answer as those raters and subtract their own answers from a
 * group's figures, so unknown addresses need a closer look before approval.
 */
export async function listPendingSuggestions(db: Db, orgId: string, assessmentId: string): Promise<PendingSuggestion[]> {
  const rows = await db
    .select({
      id: raterSuggestion.id,
      email: raterSuggestion.email,
      group: raterSuggestion.groupTag,
      known: sql<boolean>`exists (select 1 from "person" p where p."org_id" = ${orgId} and lower(p."email") = lower(${raterSuggestion.email}))`,
    })
    .from(raterSuggestion)
    .innerJoin(assessment, eq(assessment.id, raterSuggestion.assessmentId))
    .where(and(eq(assessment.orgId, orgId), eq(raterSuggestion.assessmentId, assessmentId), eq(raterSuggestion.status, "pending")))
    .orderBy(asc(raterSuggestion.createdAt), asc(raterSuggestion.email));
  return rows.flatMap((r) => {
    const group = readRaterGroup(r.group);
    return group ? [{ id: r.id, email: r.email, group, known: Boolean(r.known) }] : [];
  });
}

export type DecideResult = { ok: true; added: boolean } | { ok: false; reason: "not-found" | "closed" };

/** Approve a suggestion (adding the rater, not yet sending) or decline it. */
export async function decideSuggestion(
  db: Db,
  orgId: string,
  assessmentId: string,
  suggestionId: string,
  approve: boolean,
): Promise<DecideResult> {
  const [s] = await db
    .select({ email: raterSuggestion.email, group: raterSuggestion.groupTag })
    .from(raterSuggestion)
    .innerJoin(assessment, eq(assessment.id, raterSuggestion.assessmentId))
    .where(
      and(
        eq(assessment.orgId, orgId),
        eq(raterSuggestion.assessmentId, assessmentId),
        eq(raterSuggestion.id, suggestionId),
        eq(raterSuggestion.status, "pending"),
      ),
    );
  if (!s) return { ok: false, reason: "not-found" };
  let added = false;
  if (approve) {
    const result = await addRaters(db, orgId, assessmentId, [{ email: s.email, group: s.group, line: 1 }]);
    if (!result.ok) return result;
    added = result.added > 0;
  }
  await db
    .update(raterSuggestion)
    .set({ status: approve ? "approved" : "declined" })
    .where(and(eq(raterSuggestion.id, suggestionId), eq(raterSuggestion.assessmentId, assessmentId)));
  return { ok: true, added };
}

// --- What raters and the person answer (task 4) ----------------------------------

/**
 * For a rater's survey page: the first name of the person a 360 is about, or
 * null when the assessment isn't a 360. The survey code never reads the
 * people list, so the page asks here. Takes an assessment the caller already
 * reached through a valid link.
 */
export async function raterView(db: Db, assessmentId: string): Promise<{ firstName: string } | null> {
  const [row] = await db
    .select({ name: person.name })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, assessment.orgId)))
    .where(and(eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  return row ? { firstName: firstName(row.name) } : null;
}

/** Survey sections with the person's first name put into each statement and question. */
export function personalizeSections(sections: SurveySection[], name: string): SurveySection[] {
  return sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, text: personalize(i.text, name) })) }));
}

/** The rating statements the person rates themselves on: no open questions. */
export async function selfSections(db: Db, assessmentId: string, name: string): Promise<SurveySection[]> {
  const sections = await getSurveySections(db, assessmentId);
  return personalizeSections(sections, name)
    .map((s) => ({ ...s, items: s.items.filter((i) => i.type === "rating") }))
    .filter((s) => s.items.length > 0);
}

/** The person's own ratings so far. */
export async function getSelfRating(db: Db, assessmentId: string): Promise<Answers> {
  const rows = await db.select().from(selfRating).where(eq(selfRating.assessmentId, assessmentId));
  return Object.fromEntries(rows.map((r) => [r.itemId, { rating: r.rating, dontKnow: r.dontKnow }]));
}

export type SelfRatingResult = { ok: true } | { ok: false; reason: "invalid" | "closed" } | { ok: false; reason: "missing"; missing: string[] };

/**
 * Save the person's own ratings, from their private link. With `final`, every
 * statement needs an answer and the send time is noted. They can change their
 * ratings until the 360 closes. Stored apart from raters' answers.
 */
export async function saveSelfRating(db: Db, token: string, input: unknown, final: boolean): Promise<SelfRatingResult> {
  const page = await getSubjectPage(db, token);
  if (page.state !== "ok" || page.status === "draft") return { ok: false, reason: "invalid" };
  if (page.status === "closed" || (page.closeAt !== null && page.closeAt <= new Date())) return { ok: false, reason: "closed" };
  const items = (await selfSections(db, page.assessmentId, page.personName)).flatMap((s) => s.items);
  const answers = cleanAnswers(items, input).filter((a) => a.rating !== null || a.dontKnow);
  if (final) {
    const missing = missingRatings(items, answers);
    if (missing.length) return { ok: false, reason: "missing", missing: missing.map((m) => m.id) };
  }
  await db.transaction(async (tx) => {
    await tx.delete(selfRating).where(eq(selfRating.assessmentId, page.assessmentId));
    if (answers.length) {
      await tx
        .insert(selfRating)
        .values(answers.map((a) => ({ assessmentId: page.assessmentId, itemId: a.itemId, rating: a.rating, dontKnow: a.dontKnow })));
    }
    if (final) await tx.update(assessment).set({ selfRatedAt: new Date() }).where(eq(assessment.id, page.assessmentId));
  });
  return { ok: true };
}
