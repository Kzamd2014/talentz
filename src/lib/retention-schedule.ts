import { getDb } from "@/db";
import { runRetention } from "@/lib/data/retention";

const DAY = 86_400_000;

/** Run the cleanup a minute after start-up, then once a day. */
export function startRetentionSchedule() {
  const run = async () => {
    try {
      const t = await runRetention(getDb());
      console.log(`Retention cleanup: ${t.drafts} saved answers, ${t.invites} survey emails, ${t.comments} comments deleted.`);
    } catch (error) {
      console.error("Retention cleanup failed", error instanceof Error ? error.message : error);
    }
  };
  setTimeout(run, 60_000).unref();
  setInterval(run, DAY).unref();
}
