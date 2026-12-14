/**
 * Load sample data: one sample organization with an engagement pulse that
 * already has responses, a change with two readiness rounds, teams with a sample manager, and two development plans. Re-running replaces the sample organization (and
 * everything in it) but touches nothing else.
 *
 * Run with: npm run db:seed
 */
import { eq } from "drizzle-orm";
import { syncBundledTemplates } from "../templates/sync";
import { createDb } from "./index";
import { sampleAssessmentName, sampleChange, sampleManager, sampleRespondents } from "./sample-data";
import { loadSampleAssessment, loadSampleChange, loadSampleTeams } from "./sample-org";
import { organization } from "./schema";

export const SAMPLE_ORG_ID = "00000000-0000-4000-8000-000000000001";

async function main() {
  const { db, client } = createDb();

  try {
    await syncBundledTemplates(db);
    await db.delete(organization).where(eq(organization.id, SAMPLE_ORG_ID));
    await db.insert(organization).values({ id: SAMPLE_ORG_ID, name: "Sample Organization" });
    await loadSampleAssessment(db, SAMPLE_ORG_ID);
    await loadSampleChange(db, SAMPLE_ORG_ID);
    await loadSampleTeams(db, SAMPLE_ORG_ID, { manager: "sample-account" });

    const responded = sampleRespondents.filter((p) => p.responded).length;
    console.log(
      `Sample data loaded: "${sampleAssessmentName}" with ${responded} responses from ${sampleRespondents.length} invites, the change "${sampleChange.name}" with two readiness rounds, two teams, and two development plans (one shared with the sample manager). Sign in as the manager with ${sampleManager.email} (the link arrives in Mailpit).`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});
