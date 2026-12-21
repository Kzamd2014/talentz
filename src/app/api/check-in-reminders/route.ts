import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { runChannelNotices } from "@/lib/data/channels";
import { runCheckInReminders } from "@/lib/data/check-in-reminders";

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
  const totals = await runCheckInReminders(getDb());
  // Slack or Teams "closing soon" and "closed" messages ride on the same daily call.
  const channel = await runChannelNotices(getDb());
  return Response.json({ ok: true, ...totals, channel });
}
