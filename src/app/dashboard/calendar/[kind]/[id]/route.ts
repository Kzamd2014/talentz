import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { calendarResponse } from "@/lib/calendar/ics";
import { isCalendarKind } from "@/lib/calendar/kinds";
import { practitionerEntry } from "@/lib/data/calendar";
import { isUuid } from "@/lib/ids";

/** A calendar file for a date on the dashboard. `tz` is the browser's time zone, for a survey's closing day. */
export async function GET(request: Request, { params }: RouteContext<"/dashboard/calendar/[kind]/[id]">) {
  const practitioner = await requirePractitioner();
  const { kind, id } = await params;
  const timeZone = new URL(request.url).searchParams.get("tz") ?? "UTC";
  const entry = isCalendarKind(kind) && isUuid(id) ? await practitionerEntry(getDb(), practitioner.orgId, kind, id, timeZone) : null;
  return entry ? calendarResponse(`${kind}.ics`, entry) : new Response("Not found", { status: 404 });
}
