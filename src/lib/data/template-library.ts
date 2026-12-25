/**
 * The organization's own templates: saved from an assessment or imported from
 * a file, and exported again as a file. Like every data function, each one
 * takes the practitioner's organization id. Reads questions, never invites,
 * responses or answers.
 */
import { and, asc, count, eq, isNull, or } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, organization, person, stakeholder, team, template, user } from "@/db/schema";
import { cleanTemplate, type OrgDetails } from "@/lib/packs/clean";
import { type PackTemplate, plainText } from "@/lib/packs/format";
import { draftExtras, getAssessmentForBuilder } from "./builder";
import { isPseudonymous } from "./pseudonyms";

/** The most templates one organization can keep of its own. */
export const MAX_OWN_TEMPLATES = 200;

type Row = typeof template.$inferSelect;

const toPack = (t: Row): PackTemplate => ({
  name: t.name,
  description: t.description ?? "",
  kind: t.kind,
  license: t.license,
  content: { ...t.content, audience: t.content.audience === "360" ? "360" : "team" },
});

export type LibraryTemplate = PackTemplate & { id: string; own: boolean };

const visibleTo = (orgId: string) => or(isNull(template.orgId), eq(template.orgId, orgId));

/** Bundled templates and the organization's own, by name. */
export async function listLibrary(db: Db, orgId: string): Promise<LibraryTemplate[]> {
  const rows = await db.select().from(template).where(visibleTo(orgId)).orderBy(asc(template.name), asc(template.createdAt));
  return rows.map((t) => ({ ...toPack(t), id: t.id, own: t.orgId !== null }));
}

/** Names that mustn't leave the organization in a file. */
async function orgDetails(db: Db, orgId: string): Promise<OrgDetails> {
  const [[org], people, users, stakeholders, teams, hideNames] = await Promise.all([
    db.select({ name: organization.name }).from(organization).where(eq(organization.id, orgId)),
    db.select({ name: person.name }).from(person).where(eq(person.orgId, orgId)),
    db.select({ name: user.name }).from(user).where(eq(user.organizationId, orgId)),
    db.select({ name: stakeholder.name }).from(stakeholder).where(eq(stakeholder.orgId, orgId)),
    db.select({ name: team.name }).from(team).where(eq(team.orgId, orgId)),
    isPseudonymous(db, orgId),
  ]);
  // A stakeholder can be a person ("Jordan Lee", "Anna van der Berg") or a group ("Shift supervisors").
  const looksLikeAPerson = (name: string) => name.trim().split(/\s+/).filter((w) => /^\p{Lu}/u.test(w)).length > 1;
  const [persons, groups] = [stakeholders.filter((s) => looksLikeAPerson(s.name)), stakeholders.filter((s) => !looksLikeAPerson(s.name))];
  return {
    orgName: org?.name ?? "",
    names: [...people, ...users, ...persons].map((r) => r.name),
    groups: [...teams, ...groups].map((r) => r.name),
    hideNames,
  };
}

export type Shareable = LibraryTemplate & { replaced: number; check: string[] };

/**
 * Templates exactly as a file would hold them. The organization's own are
 * cleaned again each time, since people may have joined since they were
 * saved; bundled ones are public already. Ids that aren't available to this
 * organization are left out.
 */
export async function getShareable(db: Db, orgId: string, ids: string[]): Promise<Shareable[]> {
  const wanted = new Set(ids);
  const chosen = (await listLibrary(db, orgId)).filter((t) => wanted.has(t.id));
  if (!chosen.some((t) => t.own)) return chosen.map((t) => ({ ...t, replaced: 0, check: [] }));
  const org = await orgDetails(db, orgId);
  return chosen.map(({ id, own, ...pack }) => {
    if (!own) return { id, own, ...pack, replaced: 0, check: [] };
    const { template: cleaned, replaced, check } = cleanTemplate(pack, org);
    return { id, own, ...cleaned, replaced, check };
  });
}

export type AssessmentAsTemplate = { template: PackTemplate; replaced: number; check: string[] };

/** An assessment's questions as a template, with the organization's details taken out. Null if it isn't theirs. */
export async function assessmentAsTemplate(
  db: Db,
  orgId: string,
  assessmentId: string,
  /** What the practitioner typed; without it, a starting point to edit. */
  typed?: { name: string; description: string },
): Promise<AssessmentAsTemplate | null> {
  const a = await getAssessmentForBuilder(db, orgId, assessmentId);
  if (!a) return null;
  const [source] = await db
    .select({ kind: assessment.kind, ongoing: assessment.ongoing, subject: person.name, from: template })
    .from(assessment)
    .leftJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .leftJoin(template, eq(template.id, assessment.templateId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!source) return null;
  const is360 = source.kind === "feedback_360";
  // Suggested actions live on the template; keep those whose section is still here under the same name.
  const suggestions = new Map((source.from?.content.competencies ?? []).map((c) => [c.name, c.suggestions]));
  const pack: PackTemplate = {
    // A 360's own name carries the person's code, so it isn't offered.
    name: plainText(typed ? typed.name : is360 ? (source.from?.name ?? "") : a.draft.name),
    description: plainText(typed?.description),
    kind: is360 ? "competency" : (source.from?.kind ?? "pulse"),
    // Questions adapted from a licensed template keep its credit.
    license: source.from?.license ? credit(source.from.name, source.from.license) : null,
    content: {
      audience: is360 ? "360" : "team",
      ...(source.ongoing ? { ongoing: true } : {}),
      competencies: a.draft.competencies.map((c) => {
        const actions = suggestions.get(c.name);
        return {
          name: c.name,
          ...(c.description ? { description: c.description } : {}),
          ...(c.targetLevel === null ? {} : { targetLevel: c.targetLevel }),
          items: c.items.map(({ text, allowDontKnow }) => ({ text, allowDontKnow })),
          ...(actions?.length ? { suggestions: actions } : {}),
        };
      }),
      ...(a.draft.extraQuestions.length ? { extraQuestions: draftExtras(a.draft) } : {}),
    commentQuestions: a.draft.commentQuestions.map((q) => q.text),
    },
  };
  const org = await orgDetails(db, orgId);
  return cleanTemplate(pack, { ...org, subject: is360 ? (source.subject ?? undefined) : undefined });
}

/** "Based on X. License", without stacking up when a copy is copied again. */
function credit(name: string, license: string) {
  return license.startsWith("Based on ") ? license : `Based on "${name}". ${license}`.slice(0, 500);
}

export type AddResult = { ok: true; ids: string[] } | { ok: false; reason: "full" | "not-found" };

/** Add templates to the organization's own, all or none. */
export async function addTemplates(db: Db, orgId: string, templates: PackTemplate[]): Promise<AddResult> {
  return db.transaction(async (tx) => {
    // One at a time per organization, so the limit holds.
    const [org] = await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).for("update");
    if (!org) return { ok: false, reason: "not-found" };
    const [{ n }] = await tx.select({ n: count() }).from(template).where(eq(template.orgId, orgId));
    if (n + templates.length > MAX_OWN_TEMPLATES) return { ok: false, reason: "full" };
    const ids: string[] = [];
    for (const t of templates) {
      const [row] = await tx
        .insert(template)
        // Never a key: that marks bundled templates, and the published questions among them.
        .values({ orgId, key: null, name: t.name, description: t.description || null, kind: t.kind, license: t.license, content: t.content })
        .returning({ id: template.id });
      ids.push(row.id);
    }
    return { ok: true, ids };
  });
}

/** Delete one of the organization's own templates. Assessments made from it keep their questions. */
export async function deleteTemplate(db: Db, orgId: string, id: string): Promise<boolean> {
  const gone = await db
    .delete(template)
    .where(and(eq(template.id, id), eq(template.orgId, orgId)))
    .returning({ id: template.id });
  return gone.length > 0;
}

/** Which of these the organization already has, question for question. */
export function alreadyHere(library: LibraryTemplate[], incoming: PackTemplate): "same" | "same-name" | null {
  const fingerprint = (t: PackTemplate) =>
    JSON.stringify([
      t.content.audience,
      t.content.competencies.map((c) => [c.name, c.items.map((i) => i.text)]),
      t.content.commentQuestions,
      t.content.extraQuestions ?? [],
    ]);
  const named = library.filter((t) => t.name.toLowerCase() === incoming.name.toLowerCase());
  if (named.some((t) => fingerprint(t) === fingerprint(incoming))) return "same";
  return named.length ? "same-name" : null;
}
