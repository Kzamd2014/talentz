/** `npm run reminders`: send any check-in reminders that are due, once. */
import { runCheckInReminders } from "../lib/data/check-in-reminders";
import { createDb } from "./index";

async function main() {
  const { db, client } = createDb();
  try {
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
