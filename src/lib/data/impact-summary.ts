/**
 * Optional AI "What moved" summary for the impact dashboard (Release 5 task 12).
 * With the organization's own AI key, a short summary of the figures already
 * shown; without one, or if the AI fails, the dashboard's own sentences.
 * Nothing is saved.
 *
 * What the AI gets: the "What moved" sentences for surveys, readiness,
 * adoption and bench strength, from getImpact (frozen, floor-passing
 * figures) for everyone, with every title and section name passed through
 * redact() along with the names of the organization's people. Never a
 * team's or group's figures: with a group chosen, Talentz's own sentences
 * are used and no AI is called. Never
 * 360 cohorts (their names often name a group of people), talent reviews
 * (worked out from placements), names, comments, groups' sizes or fairness
 * fields, which getImpact doesn't read anyway.
 */
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { person } from "@/db/schema";
import type { AiClient } from "@/lib/ai/provider";
import { redactor } from "@/lib/ai/redact";
import { summarizeImpactWithAi } from "@/lib/ai/write";
import { whatMoved } from "@/lib/impact/wording";
import { aiClient } from "./ai";
import { getImpact, type ImpactFilter, type ImpactSeries } from "./impact";

const FALLBACK = "The AI couldn't help just now, so this is Talentz's own wording.";
const plain = (text: string) => text.replaceAll("**", "");

/** The sentences the AI may see: no cohorts or talent reviews, titles redacted. */
export function impactSummaryLines(series: ImpactSeries[], knownNames: string[] = []): string[] {
  const hide = redactor(knownNames);
  const safe = series
    .filter((s) => s.kind !== "cohort" && s.kind !== "review")
    .map((s) => ({
      ...s,
      title: hide(s.title),
      href: "",
      parts: s.parts?.map((p) => ({ ...p, name: hide(p.name) })),
    }));
  return whatMoved(safe).map((m) => plain(m.text));
}

export type ImpactSummary = { ok: true; source: "ai" | "bundled"; paragraphs: string[]; notice?: string } | { ok: false; reason: "nothing" };

export async function draftImpactSummary(
  db: Db,
  orgId: string,
  filter: ImpactFilter,
  opts: { client?: AiClient; timeoutMs?: number } = {},
): Promise<ImpactSummary> {
  const impact = await getImpact(db, orgId, filter);
  const bundled = whatMoved(impact.series).map((m) => plain(m.text));
  if (!bundled.length) return { ok: false, reason: "nothing" };
  // A group's figures never go to the AI.
  if (filter.group) return { ok: true, source: "bundled", paragraphs: bundled };
  const people = await db.select({ name: person.name }).from(person).where(eq(person.orgId, orgId));
  const knownNames = [...new Set(people.flatMap((p) => p.name.split(/[^\p{L}'-]+/u)).filter((w) => w.length >= 3))];
  const lines = impactSummaryLines(impact.series, knownNames);
  const ai = lines.length ? await aiClient(db, orgId, opts.client) : null;
  if (!ai) return { ok: true, source: "bundled", paragraphs: bundled };
  try {
    return { ok: true, source: "ai", paragraphs: await summarizeImpactWithAi(ai, lines, opts.timeoutMs) };
  } catch (error) {
    console.error("AI impact summary failed:", error instanceof Error ? error.message : error);
    return { ok: true, source: "bundled", paragraphs: bundled, notice: FALLBACK };
  }
}
