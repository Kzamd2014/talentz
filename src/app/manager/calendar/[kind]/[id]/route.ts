import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { calendarResponse } from "@/lib/calendar/ics";
import { isCalendarKind } from "@/lib/calendar/kinds";
import { managerEntry } from "@/lib/data/calendar";
import { isUuid } from "@/lib/ids";

/** A calendar file for a date in the manager view. Access is checked again on every download. */
export async function GET(_request: Request, { params }: RouteContext<"/manager/calendar/[kind]/[id]">) {
  const manager = await requireManager();
  const { kind, id } = await params;
  const entry = isCalendarKind(kind) && isUuid(id) ? await managerEntry(getDb(), manager.orgId, manager.userId, kind, id) : null;
  return entry ? calendarResponse(`${kind}.ics`, entry) : new Response("Not found", { status: 404 });
}
