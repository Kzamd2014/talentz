/**
 * Sample data: an engagement pulse with responses, comments and a saved
 * action plan, loaded into an organization. Used by the seed script and by
 * the demo site's "Try the demo".
 */
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { createAssessment } from "../lib/data/builder";
import { getPlan, savePlan } from "../lib/data/plan";
import type { Db } from "./index";
import { answer, assessment, competency, invite, item, response, template } from "./schema";
import {
  sampleAssessmentName,
  sampleComments,
  sampleRespondents,
  sampleTemplateKey,
  typicalScores,
} from "./sample-data";

/** Small deterministic random generator so the sample data is the same every run. */
export function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

/** Add the sample assessment to an organization. Bundled templates must be loaded. Returns its id. */
export async function loadSampleAssessment(db: Db, orgId: string, random = seededRandom(42)): Promise<string> {
  const [pulse] = await db.select().from(template).where(eq(template.key, sampleTemplateKey));
  const assessmentId = await createAssessment(db, orgId, pulse.id, sampleAssessmentName);
  if (!assessmentId) throw new Error("Could not create the sample assessment.");
  await db.update(assessment).set({ status: "open" }).where(eq(assessment.id, assessmentId));

  const ratingItems = await db
    .select({ id: item.id, theme: competency.name })
    .from(item)
    .innerJoin(competency, eq(competency.id, item.competencyId))
    .where(and(eq(item.assessmentId, assessmentId), eq(item.type, "rating")))
    .orderBy(asc(item.position));
  const commentItems = await db
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.assessmentId, assessmentId), eq(item.type, "comment")))
    .orderBy(asc(item.position));

  // Invites. Only token hashes are stored; the sample tokens are thrown away.
  await db.insert(invite).values(
    sampleRespondents.map((person) => ({
      assessmentId,
      email: person.email,
      groupTag: person.group,
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      sentAt: new Date(),
      used: person.responded,
    })),
  );

  // Responses, with no link back to the invites above.
  const today = new Date().toISOString().slice(0, 10);
  for (const [index, person] of sampleRespondents.filter((p) => p.responded).entries()) {
    const [responseRow] = await db
      .insert(response)
      .values({ assessmentId, groupTag: person.group, submittedOn: today })
      .returning();

    await db.insert(answer).values([
      ...ratingItems.map(({ id, theme }) => {
        const dontKnow = random() < 0.05;
        const bias = typicalScores[theme] ?? 3;
        const rating = Math.min(5, Math.max(1, Math.round(bias + (random() - 0.5) * 2.4)));
        return { responseId: responseRow.id, itemId: id, rating: dontKnow ? null : rating, dontKnow };
      }),
      ...commentItems.map(({ id }, q) => ({
        responseId: responseRow.id,
        itemId: id,
        comment: sampleComments[q][index % sampleComments[q].length],
      })),
    ]);
  }

  // Save the drafted action plan so it shows in the report.
  const plan = await getPlan(db, orgId, assessmentId);
  if (plan.state === "ready") await savePlan(db, orgId, assessmentId, plan.plan);
  return assessmentId;
}
