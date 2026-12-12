/**
 * Load sample data: one sample organization with an engagement pulse that
 * already has responses. Re-running replaces the sample organization (and
 * everything in it) but touches nothing else.
 *
 * Run with: npm run db:seed
 */
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { createAssessment } from "../lib/data/builder";
import { syncBundledTemplates } from "../templates/sync";
import { createDb } from "./index";
import { answer, assessment, competency, invite, item, organization, response, template } from "./schema";
import {
  sampleAssessmentName,
  sampleComments,
  sampleRespondents,
  sampleTemplateKey,
  typicalScores,
} from "./sample-data";

export const SAMPLE_ORG_ID = "00000000-0000-4000-8000-000000000001";

/** Small deterministic random generator so the sample data is the same every run. */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

async function main() {
  const { db, client } = createDb();
  const random = seededRandom(42);

  try {
    await syncBundledTemplates(db);
    await db.delete(organization).where(eq(organization.id, SAMPLE_ORG_ID));
    await db.insert(organization).values({ id: SAMPLE_ORG_ID, name: "Sample Organization" });

    const [pulse] = await db.select().from(template).where(eq(template.key, sampleTemplateKey));
    const assessmentId = await createAssessment(db, SAMPLE_ORG_ID, pulse.id, sampleAssessmentName);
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

    const responded = sampleRespondents.filter((p) => p.responded).length;
    console.log(
      `Sample data loaded: "${sampleAssessmentName}" with ${responded} responses from ${sampleRespondents.length} invites.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});
