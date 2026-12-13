import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { runRetention } from "@/lib/data/retention";

/**
 * The daily retention cleanup, for hosts with scheduled requests (Vercel
 * Cron calls this with `Authorization: Bearer $CRON_SECRET`). Without
 * CRON_SECRET set, it does nothing. Docker Compose installs run the cleanup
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
  const totals = await runRetention(getDb());
  return Response.json({ ok: true, ...totals });
}
