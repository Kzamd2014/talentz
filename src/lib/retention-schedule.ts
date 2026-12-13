import { getDb } from "@/db";
import { runCheckInReminders } from "@/lib/data/check-in-reminders";
import { runRetention } from "@/lib/data/retention";

const DAY = 86_400_000;

/** Run the cleanup and the check-in reminders a minute after start-up, then once a day. */
export function startRetentionSchedule() {
  const run = async () => {
    try {
      const t = await runRetention(getDb());
      console.log(`Retention cleanup: ${t.drafts} saved answers, ${t.invites} survey emails, ${t.comments} comments deleted.`);
    } catch (error) {
      console.error("Retention cleanup failed", error instanceof Error ? error.message : error);
    }
    try {
      const r = await runCheckInReminders(getDb());
      if (r.emails || r.failed) console.log(`Check-in reminders: ${r.emails} emails for ${r.plans} plans, ${r.failed} failed.`);
    } catch (error) {
      console.error("Check-in reminders failed", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(run, 60_000).unref();
  setInterval(run, DAY).unref();
}
