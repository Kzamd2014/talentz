/**
 * Suggested actions for a development goal. With the organization's AI
 * provider, the AI suggests them from the competency, levels and job title
 * only; without one, or if it fails or is slow, they come from the bundled
 * list. Nothing is saved: the practitioner picks what to add. Like
 * dev-plans.ts, nothing here reads survey data.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { devGoal, devPlan, person } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { namesFromEmails, NAME } from "@/lib/ai/redact";
import { suggestActionsWithAi } from "@/lib/ai/write";
import { bundledSuggestions, type SuggestedAction } from "@/lib/dev-plans/suggested-actions";
import { aiClient } from "./ai";

export type Suggestions =
  | { ok: true; source: "ai" | "list"; actions: SuggestedAction[]; notice?: string }
  | { ok: false; reason: "not-found" | "closed" };

export async function suggestActions(db: Db, orgId: string, goalId: string, opts: { client?: AiClient; timeoutMs?: number } = {}): Promise<Suggestions> {
  const [goal] = await db
    .select({ competency: devGoal.competency, currentLevel: devGoal.currentLevel, targetLevel: devGoal.targetLevel, status: devPlan.status, jobTitle: person.jobTitle, name: person.name, email: person.email })
    .from(devGoal)
    .innerJoin(devPlan, and(eq(devPlan.id, devGoal.planId), eq(devPlan.orgId, orgId)))
    .innerJoin(person, and(eq(person.id, devPlan.personId), eq(person.orgId, orgId)))
    .where(eq(devGoal.id, goalId));
  if (!goal) return { ok: false, reason: "not-found" };
  if (goal.status === "closed") return { ok: false, reason: "closed" };
  const list = bundledSuggestions(goal.competency);
  const ai = await aiClient(db, orgId, opts.client);
  if (!ai) return { ok: true, source: "list", actions: list };
  try {
    // A typed competency or job title could name the person: take their name out first.
    const hide = withoutName(goal.name, goal.email);
    const input = { competency: hide(goal.competency), currentLevel: goal.currentLevel, targetLevel: goal.targetLevel, jobTitle: goal.jobTitle ? hide(goal.jobTitle) : null };
    return { ok: true, source: "ai", actions: await suggestActionsWithAi(ai, input, opts.timeoutMs) };
  } catch (error) {
    console.error("AI action suggestions failed:", error instanceof Error ? error.message : error);
    return { ok: true, source: "list", actions: list, notice: "The AI couldn't suggest actions just now, so these come from Talentz's own list." };
  }
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces the person's name (any part of it, or of their email address) and any email address with "[name]". */
export function withoutName(name: string, email: string) {
  const parts = [...new Set([...name.split(/[^\p{L}'-]+/u).filter((w) => w.length >= 2), ...namesFromEmails([email])])];
  const pattern = parts.length ? new RegExp(`(?<![\\p{L}])(${parts.map(escape).join("|")})(?![\\p{L}])`, "giu") : null;
  return (text: string) => {
    const noEmail = text.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, NAME);
    return pattern ? noEmail.replace(pattern, NAME) : noEmail;
  };
}
