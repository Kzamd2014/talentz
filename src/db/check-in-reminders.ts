/** `npm run reminders`: open any repeating surveys and send any check-in reminders that are due, once. */
import { runCheckInReminders } from "../lib/data/check-in-reminders";
import { runScheduledSurveys } from "../lib/data/schedule";
import { createDb } from "./index";

async function main() {
  const { db, client } = createDb();
  try {
    const s = await runScheduledSurveys(db);
    console.log(`Repeating surveys: ${s.opened} opened, ${s.emails} links sent${s.failed ? `, ${s.failed} failed (tried again next run)` : ""}.`);
    const t = await runCheckInReminders(db);
    console.log(`Check-in reminders: ${t.emails} emails for ${t.plans} plans${t.failed ? `, ${t.failed} plans failed (tried again next run)` : ""}.`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Check-in reminders failed:", error);
  process.exit(1);
});
