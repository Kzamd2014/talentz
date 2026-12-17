/**
 * Optional AI drafting for Release 4 (task 14): a plain-language 360 summary
 * and suggested actions for a 9-box next step. With no AI key, or if the AI
 * fails or is slow, Talentz's own wording is used. Nothing is saved: the
 * practitioner reads the draft and writes what they keep.
 *
 * What the AI gets:
 *  - 360 summary: summaryInput() only (competency names with rounded
 *    all-rater averages, own rating, target, keyword theme names and counts),
 *    with the person's name taken out. Only for a 360 whose results show.
 *  - Next step: the box's fixed next-step sentence and nothing else.
 * Never a name, email, note, placement history, rater group or comment.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, devPlan, person } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { redact } from "@/lib/ai/redact";
import { suggestForNextStepWithAi, summarize360WithAi } from "@/lib/ai/write";
import { buildReport } from "@/lib/feedback/report";
import { bundledSummary, summaryInput } from "@/lib/feedback/summary";
import { aiClient } from "./ai";
import { get360Results } from "./feedback-results";
import { withoutName } from "./suggestions";
import { nextStepHint } from "./talent-grid";

const FALLBACK = "The AI couldn't help just now, so this is Talentz's own wording.";

export type SummaryDraft = { ok: true; source: "ai" | "bundled"; paragraphs: string[]; notice?: string } | { ok: false; reason: "not-found" | "not-ready" };

export async function draft360Summary(db: Db, orgId: string, assessmentId: string, opts: { client?: AiClient; timeoutMs?: number } = {}): Promise<SummaryDraft> {
  const [subject] = await db
    .select({ name: person.name, email: person.email })
    .from(assessment)
    .innerJoin(person, and(eq(person.id, assessment.subjectPersonId), eq(person.orgId, orgId)))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "feedback_360")));
  if (!subject) return { ok: false, reason: "not-found" };
  const results = await get360Results(db, orgId, assessmentId);
  if (results.state !== "ready") return { ok: false, reason: results.state === "not-found" ? "not-found" : "not-ready" };
  const themes = results.themes.flatMap((q) => q.themes.map((t) => ({ name: t.name, count: t.count })));
  const hideName = withoutName(subject.name, subject.email);
  // Competency names can be written by the practitioner, so they also go through redact().
  const input = summaryInput(buildReport(results), themes, (text) => redact(hideName(text)));
  const bundled = bundledSummary(input);
  const ai = await aiClient(db, orgId, opts.client);
  if (!ai) return { ok: true, source: "bundled", paragraphs: bundled };
  try {
    return { ok: true, source: "ai", paragraphs: await summarize360WithAi(ai, input, opts.timeoutMs) };
  } catch (error) {
    console.error("AI 360 summary failed:", error instanceof Error ? error.message : error);
    return { ok: true, source: "bundled", paragraphs: bundled, notice: FALLBACK };
  }
}

export type StepSuggestions =
  | { ok: true; source: "ai" | "bundled"; step: string; actions: { text: string; kind: "on_the_job" | "with_others" | "learning" }[]; notice?: string }
  | { ok: false; reason: "not-found" };

/** Suggested actions for the next step of a person's placement, for their open plan in this organization. */
export async function suggestForNextStep(
  db: Db,
  orgId: string,
  planId: string,
  reviewId: string,
  opts: { client?: AiClient; timeoutMs?: number } = {},
): Promise<StepSuggestions> {
  const [plan] = await db
    .select({ personId: devPlan.personId })
    .from(devPlan)
    .where(and(eq(devPlan.orgId, orgId), eq(devPlan.id, planId), eq(devPlan.status, "open")));
  if (!plan) return { ok: false, reason: "not-found" };
  const hint = await nextStepHint(db, orgId, reviewId, plan.personId);
  if (!hint) return { ok: false, reason: "not-found" };
  const step = hint.box.nextStep;
  const bundled = [{ text: step, kind: "on_the_job" as const }];
  const ai = await aiClient(db, orgId, opts.client);
  if (!ai) return { ok: true, source: "bundled", step, actions: bundled };
  try {
    return { ok: true, source: "ai", step, actions: await suggestForNextStepWithAi(ai, step, opts.timeoutMs) };
  } catch (error) {
    console.error("AI next-step suggestions failed:", error instanceof Error ? error.message : error);
    return { ok: true, source: "bundled", step, actions: bundled, notice: FALLBACK };
  }
}
