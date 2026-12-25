import { getDb } from "@/db";
import { clearOldSignIns } from "@/lib/data/activity";
import { runChannelNotices } from "@/lib/data/channels";
import { runCheckInReminders } from "@/lib/data/check-in-reminders";
import { checkDirectories } from "@/lib/data/directory-check";
import { recheckDomains } from "@/lib/data/domains";
import { runRetention } from "@/lib/data/retention";
import { runScheduledSurveys } from "@/lib/data/schedule";

const DAY = 86_400_000;

/** Run the cleanup, the check-in reminders, the email domain check and the staff directory check a minute after start-up, then once a day. */
export function startRetentionSchedule() {
  const run = async () => {
    try {
      const t = await runRetention(getDb());
      console.log(`Retention cleanup: ${t.drafts} saved answers, ${t.invites} survey emails, ${t.comments} comments deleted.`);
    } catch (error) {
      console.error("Retention cleanup failed", error instanceof Error ? error.message : error);
    }
    try {
      const s = await runScheduledSurveys(getDb());
      if (s.opened || s.emails || s.failed) console.log(`Repeating surveys: ${s.opened} opened, ${s.emails} links sent, ${s.failed} failed.`);
    } catch (error) {
      console.error("Repeating surveys failed", error instanceof Error ? error.message : error);
    }
    try {
      const r = await runCheckInReminders(getDb());
      if (r.emails || r.failed) console.log(`Check-in reminders: ${r.emails} emails for ${r.plans} plans, ${r.failed} failed.`);
    } catch (error) {
      console.error("Check-in reminders failed", error instanceof Error ? error.message : error);
    }
    try {
      const c = await runChannelNotices(getDb());
      if (c.closingSoon || c.closed) console.log(`Channel messages: ${c.closingSoon} closing soon, ${c.closed} closed.`);
    } catch (error) {
      console.error("Channel messages failed", error instanceof Error ? error.message : error);
    }
    try {
      await clearOldSignIns(getDb());
      const d = await recheckDomains(getDb());
      if (d.missing) console.log(`Email domains: ${d.checked} checked, ${d.missing} without their DNS record, ${d.lapsed} no longer proved.`);
    } catch (error) {
      console.error("Email domain check failed", error instanceof Error ? error.message : error);
    }
    try {
      const d = await checkDirectories(getDb());
      if (d.checked || d.failed) console.log(`Staff directories: ${d.checked} checked, ${d.failed} couldn't be read.`);
    } catch {
      // Not logged in detail: an error can repeat staff details.
      console.error("Staff directory check failed");
    }
  };
  setTimeout(run, 60_000).unref();
  setInterval(run, DAY).unref();
}
