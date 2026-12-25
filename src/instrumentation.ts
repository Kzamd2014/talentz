/**
 * Runs once when the server starts. On a long-running server (Docker Compose,
 * `npm start`), schedules the daily retention cleanup inside the app, so no
 * extra service is needed, sends check-in reminders and checks staff
 * directories on the same daily run. Vercel runs both through Vercel Cron instead (vercel.json), and
 * RETENTION_SCHEDULE=off turns this off.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.VERCEL || process.env.NODE_ENV !== "production") return;
  if (process.env.RETENTION_SCHEDULE === "off" || !process.env.DATABASE_URL) return;
  const { startRetentionSchedule } = await import("./lib/retention-schedule");
  startRetentionSchedule();
}
