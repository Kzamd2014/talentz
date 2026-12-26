/**
 * Optional AI features for an organization: its settings (the key is stored
 * encrypted and never sent back to the browser), AI comment themes and AI
 * action plan drafts. Everything here works from getResults, so the
 * anonymity floor applies: nothing is sent to an AI provider for an
 * assessment under 5 responses, and group breakdowns are never sent.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { type ActionPlanContent, aiThemes, assessment, invite, organization } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { type AiClient, type AiProvider, type AiSettings, clientFor } from "@/lib/ai/provider";
import { namesFromEmails, redactor } from "@/lib/ai/redact";
import { type AiSettingsInput, validateAiSettings } from "@/lib/ai/settings";
import { passesFloor } from "@/lib/privacy/floor";
import { type AiTheme, draftPlanWithAi, writeThemes } from "@/lib/ai/write";
import { getPlan } from "./plan";
import { namesToHide } from "./names-to-hide";
import { getResults } from "./results";
import { participantSurveys } from "./training";

/** What the settings page may show. Never includes the key. */
export type AiSettingsView = { provider: AiProvider | null; baseUrl: string | null; model: string | null; hasKey: boolean };

export async function getAiSettingsView(db: Db, orgId: string): Promise<AiSettingsView> {
  const [org] = await db
    .select({
      provider: organization.aiProvider,
      baseUrl: organization.aiBaseUrl,
      model: organization.aiModel,
      key: organization.aiKeyEncrypted,
    })
    .from(organization)
    .where(eq(organization.id, orgId));
  if (!org?.provider || !org.key) return { provider: null, baseUrl: null, model: null, hasKey: false };
  return { provider: org.provider as AiProvider, baseUrl: org.baseUrl, model: org.model, hasKey: true };
}

export type SaveResult = { ok: true } | { ok: false; error: string };

export async function saveAiSettings(db: Db, orgId: string, input: AiSettingsInput): Promise<SaveResult> {
  const current = await getAiSettingsView(db, orgId);
  // A saved key is only kept when the provider stays the same.
  const keepKey = current.hasKey && current.provider === input.provider;
  const check = validateAiSettings(input, keepKey);
  if (!check.ok) return check;
  if (check.off) {
    await removeAiSettings(db, orgId);
    return { ok: true };
  }
  await db
    .update(organization)
    .set({
      aiProvider: check.provider,
      aiBaseUrl: check.baseUrl,
      aiModel: check.model,
      ...(check.apiKey ? { aiKeyEncrypted: encryptSecret(check.apiKey) } : {}),
    })
    .where(eq(organization.id, orgId));
  return { ok: true };
}

export async function removeAiSettings(db: Db, orgId: string) {
  await db
    .update(organization)
    .set({ aiProvider: null, aiBaseUrl: null, aiModel: null, aiKeyEncrypted: null })
    .where(eq(organization.id, orgId));
}

/** The org's AI settings with the key decrypted, for server use only. Null when AI is off. */
export async function loadAiSettings(db: Db, orgId: string): Promise<AiSettings | null> {
  const [org] = await db.select().from(organization).where(eq(organization.id, orgId));
  if (!org?.aiProvider || !org.aiKeyEncrypted) return null;
  const apiKey = decryptSecret(org.aiKeyEncrypted);
  if (!apiKey) return null;
  return { provider: org.aiProvider as AiProvider, baseUrl: org.aiBaseUrl, model: org.aiModel, apiKey };
}

/** The org's AI client, or null when AI is off. Tests pass their own client instead. */
export async function aiClient(db: Db, orgId: string, client?: AiClient): Promise<AiClient | null> {
  if (client) return client;
  const settings = await loadAiSettings(db, orgId);
  return settings ? clientFor(settings) : null;
}

/** Saved AI themes, if they were written from the current set of responses. */
export async function getAiThemes(db: Db, orgId: string, assessmentId: string, responses: number): Promise<AiTheme[] | null> {
  // Belt and braces: themes are only written above the floor, but never show any below it.
  if (!passesFloor(responses)) return null;
  const [row] = await db
    .select({ content: aiThemes.content, responses: aiThemes.responses })
    .from(aiThemes)
    .innerJoin(assessment, eq(assessment.id, aiThemes.assessmentId))
    .where(and(eq(assessment.orgId, orgId), eq(aiThemes.assessmentId, assessmentId)));
  return row && row.responses === responses ? row.content.themes : null;
}

const AI_FAILED = "The AI couldn't write this just now, so the results without AI are shown. You can try again later.";

export const AI_AFTER_DELETE =
  "Themes can't be written with AI now: the email addresses used to take names out of comments were deleted, as set under How long data is kept in Settings.";

export const AI_ONGOING =
  "Themes can't be written with AI for an ongoing survey: people's addresses, which are used to take names out of comments, are deleted 30 days after their link is sent.";

/** Ask the AI for comment themes and save them for the report. */
export async function generateAiThemes(db: Db, orgId: string, assessmentId: string, client?: AiClient): Promise<SaveResult> {
  const results = await getResults(db, orgId, assessmentId);
  if (results.state === "not-found") return { ok: false, error: "This assessment wasn't found." };
  if (results.state === "locked") return { ok: false, error: "Themes can be written once 5 people have answered." };
  if (results.ongoing) return { ok: false, error: AI_ONGOING };
  if (results.comments.length === 0) return { ok: false, error: "There are no comments to group." };
  const ai = await aiClient(db, orgId, client);
  if (!ai) return { ok: false, error: "Add an AI provider in Settings first." };

  // Names to remove come from the invite emails. Once those are deleted under
  // the retention settings, nothing could be redacted, so refuse.
  const [kept] = await db
    .select({ invitesDeletedAt: assessment.invitesDeletedAt })
    .from(assessment)
    .where(eq(assessment.id, assessmentId));
  if (kept?.invitesDeletedAt) return { ok: false, error: AI_AFTER_DELETE };
  // A training program's managers write about the people who took part, so those names come out too.
  const others = await participantSurveys(db, orgId, assessmentId);
  if (others.some((o) => o.invitesDeletedAt)) return { ok: false, error: AI_AFTER_DELETE };
  const emails = await db
    .select({ email: invite.email })
    .from(invite)
    .where(inArray(invite.assessmentId, [assessmentId, ...others.map((o) => o.id)]));
  // An address can't give a name written in another script, or of someone who wasn't invited.
  const listed = await namesToHide(db, orgId);
  let themes: AiTheme[];
  try {
    themes = await writeThemes(ai, results.comments, redactor(namesFromEmails(emails.map((e) => e.email)), listed));
  } catch (error) {
    console.error("AI themes failed:", error instanceof Error ? error.message : error);
    return { ok: false, error: AI_FAILED };
  }
  const content = { themes };
  await db
    .insert(aiThemes)
    .values({ assessmentId, responses: results.responses, content })
    .onConflictDoUpdate({ target: aiThemes.assessmentId, set: { responses: results.responses, content, createdAt: new Date() } });
  return { ok: true };
}

/** Go back to keyword themes. */
export async function clearAiThemes(db: Db, orgId: string, assessmentId: string): Promise<boolean> {
  const [owned] = await db
    .select({ id: assessment.id })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!owned) return false;
  await db.delete(aiThemes).where(eq(aiThemes.assessmentId, assessmentId));
  return true;
}

export type AiPlanResult = { ok: true; plan: ActionPlanContent } | { ok: false; error: string; plan?: ActionPlanContent };

/**
 * An AI-drafted action plan for the practitioner to edit. Nothing is saved.
 * If the AI fails, the template draft comes back instead.
 */
export async function draftAiPlan(db: Db, orgId: string, assessmentId: string, client?: AiClient): Promise<AiPlanResult> {
  const results = await getResults(db, orgId, assessmentId);
  if (results.state === "not-found") return { ok: false, error: "This assessment wasn't found." };
  if (results.state === "locked") return { ok: false, error: "An action plan can be made once 5 people have answered." };
  const ai = await aiClient(db, orgId, client);
  if (!ai) return { ok: false, error: "Add an AI provider in Settings first." };

  const written = await getAiThemes(db, orgId, assessmentId, results.responses);
  const themes = written ?? results.themes.map((t) => ({ name: t.name, count: t.count }));
  try {
    const plan = await draftPlanWithAi(ai, {
      name: results.name,
      sectionLabel: results.sectionLabel,
      competencies: results.scores.competencies,
      themes,
    });
    return { ok: true, plan };
  } catch (error) {
    console.error("AI plan failed:", error instanceof Error ? error.message : error);
    const fallback = await getPlan(db, orgId, assessmentId, { draft: true });
    return { ok: false, error: AI_FAILED, plan: fallback.state === "ready" ? fallback.plan : undefined };
  }
}
