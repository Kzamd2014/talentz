/**
 * Load sample data: one sample organization with an engagement-style
 * assessment that already has responses. Re-running replaces the sample
 * organization (and everything in it) but touches nothing else.
 *
 * Run with: npm run db:seed
 */
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { createDb } from "./index";
import {
  answer,
  assessment,
  competency,
  invite,
  item,
  organization,
  response,
} from "./schema";
import { sampleAssessment, sampleRespondents } from "./sample-data";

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
    await db.transaction(async (tx) => {
      await tx.delete(organization).where(eq(organization.id, SAMPLE_ORG_ID));
      await tx
        .insert(organization)
        .values({ id: SAMPLE_ORG_ID, name: "Sample Organization" });

      const [created] = await tx
        .insert(assessment)
        .values({
          orgId: SAMPLE_ORG_ID,
          name: sampleAssessment.name,
          status: "open",
        })
        .returning();

      // Competencies (themes) and their items.
      const ratingItems: { id: string; bias: number }[] = [];
      const commentItems: { id: string; comments: string[] }[] = [];
      let position = 0;
      for (const [index, theme] of sampleAssessment.themes.entries()) {
        const [row] = await tx
          .insert(competency)
          .values({
            assessmentId: created.id,
            name: theme.name,
            targetLevel: String(theme.targetLevel),
            position: index,
          })
          .returning();
        for (const text of theme.items) {
          const [itemRow] = await tx
            .insert(item)
            .values({
              assessmentId: created.id,
              competencyId: row.id,
              type: "rating",
              text,
              position: position++,
            })
            .returning();
          ratingItems.push({ id: itemRow.id, bias: theme.typicalScore });
        }
      }
      for (const prompt of sampleAssessment.commentPrompts) {
        const [itemRow] = await tx
          .insert(item)
          .values({
            assessmentId: created.id,
            type: "comment",
            text: prompt.text,
            position: position++,
          })
          .returning();
        commentItems.push({ id: itemRow.id, comments: prompt.sampleComments });
      }

      // Invites. Only token hashes are stored; the sample tokens are thrown away.
      await tx.insert(invite).values(
        sampleRespondents.map((person) => ({
          assessmentId: created.id,
          email: person.email,
          groupTag: person.group,
          tokenHash: createHash("sha256")
            .update(randomBytes(32))
            .digest("hex"),
          sentAt: new Date(),
          used: person.responded,
        })),
      );

      // Responses, with no link back to the invites above.
      const today = new Date().toISOString().slice(0, 10);
      for (const [index, person] of sampleRespondents
        .filter((p) => p.responded)
        .entries()) {
        const [responseRow] = await tx
          .insert(response)
          .values({
            assessmentId: created.id,
            groupTag: person.group,
            submittedOn: today,
          })
          .returning();

        await tx.insert(answer).values([
          ...ratingItems.map(({ id, bias }) => {
            const dontKnow = random() < 0.05;
            const rating = Math.min(
              5,
              Math.max(1, Math.round(bias + (random() - 0.5) * 2.4)),
            );
            return {
              responseId: responseRow.id,
              itemId: id,
              rating: dontKnow ? null : rating,
              dontKnow,
            };
          }),
          ...commentItems.map(({ id, comments }) => ({
            responseId: responseRow.id,
            itemId: id,
            comment: comments[index % comments.length],
          })),
        ]);
      }
    });

    const responded = sampleRespondents.filter((p) => p.responded).length;
    console.log(
      `Sample data loaded: "${sampleAssessment.name}" with ${responded} responses from ${sampleRespondents.length} invites.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});
