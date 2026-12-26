import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { clearOldSignIns } from "@/lib/data/activity";
import { runChannelNotices } from "@/lib/data/channels";
import { runCheckInReminders } from "@/lib/data/check-in-reminders";
import { checkDirectories } from "@/lib/data/directory-check";
import { recheckDomains } from "@/lib/data/domains";
import { runScheduledSurveys } from "@/lib/data/schedule";

/** Sending a large survey takes a while. */
export const maxDuration = 300;

/**
 * The daily check-in reminders, for hosts with scheduled requests (Vercel
 * Cron calls this with `Authorization: Bearer $CRON_SECRET`). Without
 * CRON_SECRET set, it does nothing. Docker Compose installs send them from
 * inside the app instead (src/instrumentation.ts).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return new Response("Not found", { status: 404 });
  const sent = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (sent.length !== expected.length || !timingSafeEqual(sent, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const surveys = await scheduledSurveys();
  try {
    const totals = await runCheckInReminders(getDb(), { budget: 45_000 });
    // Slack or Teams "closing soon" and "closed" messages ride on the same daily call.
    const channel = await runChannelNotices(getDb());
    return Response.json({ ok: true, ...totals, channel, surveys, domains: await domains(), directories: await directories() });
  } catch (error) {
    await domains();
    await directories();
    throw error;
  }
}

/** Repeating surveys open on this call too, first, since people are waiting for them. */
async function scheduledSurveys() {
  try {
    return await runScheduledSurveys(getDb(), { budget: 200_000 });
  } catch (error) {
    console.error("Scheduled surveys failed", error instanceof Error ? error.message : error);
    return { opened: 0, emails: 0, failed: 1, notices: 0 };
  }
}

/** So do clearing sign-ins over a year old from the activity log, and the daily look at proved email domains. */
async function domains() {
  try {
    await clearOldSignIns(getDb());
    return await recheckDomains(getDb(), { budget: 8_000 });
  } catch (error) {
    console.error("Email domain check failed", error instanceof Error ? error.message : error);
    return { checked: 0, missing: 0, lapsed: 0 };
  }
}

/** The daily staff directory check rides on this call too, last, so a slow directory holds up nothing else. */
async function directories() {
  try {
    return await checkDirectories(getDb(), { budget: 20_000 });
  } catch {
    // Not logged in detail: an error can repeat staff details.
    console.error("Staff directory check failed");
    return { checked: 0, failed: 0 };
  }
}
