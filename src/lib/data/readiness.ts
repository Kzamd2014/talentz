/**
 * Readiness for an assessment and across a change's rounds. Every figure
 * comes from getResults, and movement between rounds uses the same rule as
 * reruns: a step is shown only when both rounds pass the floor.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, template } from "@/db/schema";
import { type ChangeRow, compareScores } from "@/lib/scoring/score";
import { PUBLISHED_READINESS_KEY } from "@/templates/readiness-published";
import { getResults } from "./results";

export const READINESS_TEMPLATE_KEY = "change-readiness";

/** Whether to offer the readiness view: built from a readiness template, or part of a change. */
export async function hasReadinessView(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select({ changeId: assessment.changeId, key: template.key })
    .from(assessment)
    .leftJoin(template, eq(template.id, assessment.templateId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  return Boolean(row && (row.changeId || row.key === READINESS_TEMPLATE_KEY || row.key === PUBLISHED_READINESS_KEY));
}

export type Round =
  | { id: string; name: string; label: string | null; state: "ready"; responses: number; overall: number | null }
  | { id: string; name: string; label: string | null; state: "locked"; responses: number; needed: number; ongoing?: true };

export type Step =
  | { from: string; to: string; state: "ready"; overall: ChangeRow; rows: ChangeRow[] }
  | { from: string; to: string; state: "withheld" };

/** The change's rounds in order, and the movement between each pair. */
export async function getReadinessOverTime(db: Db, orgId: string, changeId: string): Promise<{ rounds: Round[]; steps: Step[] }> {
  const list = await db
    .select({ id: assessment.id, label: assessment.roundLabel })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.changeId, changeId)))
    .orderBy(asc(assessment.createdAt), asc(assessment.name));
  const results = await Promise.all(list.map((a) => getResults(db, orgId, a.id)));

  const rounds: Round[] = [];
  const ready: (Extract<Awaited<ReturnType<typeof getResults>>, { state: "ready" }> | null)[] = [];
  list.forEach((a, n) => {
    const r = results[n];
    if (r.state === "ready") {
      rounds.push({ id: a.id, name: r.name, label: a.label, state: "ready", responses: r.responses, overall: r.scores.overall.mean });
      ready.push(r);
    } else if (r.state === "locked") {
      rounds.push({ id: a.id, name: r.name, label: a.label, state: "locked", responses: r.responses, needed: r.needed, ...(r.ongoing ? { ongoing: true } : {}) });
      ready.push(null);
    }
  });

  const steps: Step[] = [];
  for (let n = 1; n < rounds.length; n++) {
    const before = ready[n - 1];
    const after = ready[n];
    const from = rounds[n - 1].id;
    const to = rounds[n].id;
    steps.push(before && after ? { from, to, state: "ready", ...compareScores(before.scores, after.scores) } : { from, to, state: "withheld" });
  }
  return { rounds, steps };
}
