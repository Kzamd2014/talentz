/**
 * Change rehearsal: guesses at how a draft announcement may land, for the
 * practitioner only. The guesses are never saved, and the draft only when it was
 * opened from a planned message and the practitioner saves it back there.
 *
 * Group figures come from getResults (through readinessView), so a group
 * shows only past the anonymity floor and the subtraction check. They pick
 * which concerns each group's card shows, here in Talentz. The AI gets the
 * draft alone, with known names hidden: no groups, scores, comments or
 * stakeholders. Without a key, or if the AI fails, fixed rules are used.
 */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { person, stakeholder, user } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { rehearseWithAi } from "@/lib/ai/rehearse";
import { type ReadinessView, readinessView } from "@/lib/readiness/view";
import { audiencesFrom } from "@/lib/rehearsal/audiences";
import { builtInGuesses } from "@/lib/rehearsal/built-in";
import { checkDraft, concernFor, type Guesses, type Rehearsal } from "@/lib/rehearsal/concerns";
import { aiClient } from "./ai";
import { getChange } from "./changes";
import { getResults } from "./results";

const AI_FAILED = "The AI couldn't help just now, so these come from Talentz's built-in rules. You can try again later.";

/** The change's latest round with readiness areas and enough answers to show. */
export async function latestReadiness(db: Db, orgId: string, assessments: { id: string; name: string; roundLabel: string | null }[]) {
  for (const a of [...assessments].reverse()) {
    const results = await getResults(db, orgId, a.id);
    if (results.state !== "ready") continue;
    const view: ReadinessView = readinessView(results);
    if (view.dimensions.some((d) => concernFor(d.name))) return { round: a.roundLabel ?? a.name, view };
  }
  return null;
}

export type RehearsalResult = { ok: true; rehearsal: Rehearsal } | { ok: false; error: string };

export async function rehearse(
  db: Db,
  orgId: string,
  changeId: string,
  input: unknown,
  opts: { client?: AiClient; timeoutMs?: number } = {},
): Promise<RehearsalResult> {
  const found = await getChange(db, orgId, changeId);
  if (!found) return { ok: false, error: "This change no longer exists." };
  const check = checkDraft(input);
  if (!check.ok) return check;

  const [readiness, map] = await Promise.all([
    latestReadiness(db, orgId, found.assessments),
    db
      .select({ name: stakeholder.name, owner: stakeholder.actionOwner, influence: stakeholder.influence, support: stakeholder.support })
      .from(stakeholder)
      .where(and(eq(stakeholder.orgId, orgId), eq(stakeholder.changeId, changeId))),
  ]);
  const who = audiencesFrom(readiness?.view ?? null, map);

  let guesses: Guesses | null = null;
  let notice: string | undefined;
  const ai = await aiClient(db, orgId, opts.client);
  if (ai) {
    const [people, colleagues] = await Promise.all([
      db.select({ name: person.name }).from(person).where(eq(person.orgId, orgId)),
      // Owners, practitioners and managers, who may not be on the people list.
      db.select({ name: user.name }).from(user).where(eq(user.organizationId, orgId)),
    ]);
    const names = [...[...people, ...colleagues].map((p) => p.name), ...map.flatMap((s) => [s.name, s.owner ?? ""])].filter(Boolean);
    try {
      guesses = await rehearseWithAi(ai, check.draft, names, opts.timeoutMs);
    } catch (error) {
      console.error("AI rehearsal failed:", error instanceof Error ? error.message : "unknown error");
      notice = AI_FAILED;
    }
  }
  return {
    ok: true,
    rehearsal: { ...(guesses ?? builtInGuesses(check.draft)), source: guesses ? "ai" : "built-in", ...(notice ? { notice } : {}), ...who, round: readiness?.round ?? null },
  };
}
