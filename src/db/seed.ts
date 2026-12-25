/**
 * Load sample data: one sample organization with an engagement pulse that
 * already has responses, a change with two readiness rounds, teams with a sample manager, two development plans, the Release 4 talent sample (360s, a cohort, talent reviews, succession), and the Release 5 sample (a year of impact, access codes, a fairness field). Re-running replaces the sample organization (and
 * everything in it) but touches nothing else.
 *
 * Run with: npm run db:seed
 */
import { eq } from "drizzle-orm";
import { syncBundledTemplates } from "../templates/sync";
import { createDb } from "./index";
import { sampleAssessmentName, sampleChange, sampleCodes, sampleManager, sampleRespondents } from "./sample-data";
import { loadSampleAssessment, loadSampleChange, loadSampleTeams } from "./sample-org";
import { loadSampleOverlap } from "./sample-overlap";
import { loadSampleRelease5, loadSampleYear } from "./sample-release5";
import { loadSampleSurvey } from "./sample-survey";
import { loadSampleTraining } from "./sample-training";
import { loadSampleTalent } from "./sample-talent";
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
    const managerId = await loadSampleTeams(db, SAMPLE_ORG_ID, { manager: "sample-account" });
    await loadSampleTalent(db, SAMPLE_ORG_ID, { managerId });
    await loadSampleYear(db, SAMPLE_ORG_ID);
    await loadSampleRelease5(db, SAMPLE_ORG_ID);
    await loadSampleOverlap(db, SAMPLE_ORG_ID);
    await loadSampleTraining(db, SAMPLE_ORG_ID);
    await loadSampleSurvey(db, SAMPLE_ORG_ID);

    const responded = sampleRespondents.filter((p) => p.responded).length;
    console.log(
      `Sample data loaded: "${sampleAssessmentName}" with ${responded} responses from ${sampleRespondents.length} invites and ${sampleCodes.used} by access code, the change "${sampleChange.name}" with two readiness rounds, two teams, two development plans (one shared with the sample manager), 360s with reruns for a leadership program cohort, three talent reviews (one with a fairness gap worth a look), a succession plan, a year of quarterly pulses and a second change for the impact page, a used sheet of access codes, two more changes that overlap, an employee survey with 48 responses, and a training program with its before, after and later surveys. Sign in as the manager with ${sampleManager.email} (the link arrives in Mailpit).`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});
