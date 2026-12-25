import { getDb } from "@/db";
import { ONLY_OWNERS, requirePractitioner } from "@/lib/auth/session";
import { activityCsv, logDay, recordActivity } from "@/lib/data/activity";

/** The activity log as a spreadsheet file, for owners. The download is itself noted in the log. */
export async function GET(request: Request) {
  const practitioner = await requirePractitioner();
  if (practitioner.role !== "owner") return new Response(ONLY_OWNERS, { status: 403 });
  const query = new URL(request.url).searchParams;
  const period = { from: logDay(query.get("from")), to: logDay(query.get("to")) };
  const csv = await activityCsv(getDb(), practitioner.orgId, period);
  await recordActivity(getDb(), practitioner, "activity_exported");
  const name = ["talentz-activity", period.from && `from-${period.from}`, period.to && `to-${period.to}`].filter(Boolean).join("-");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
