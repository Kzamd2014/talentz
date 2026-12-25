import { calendarDay, calendarResponse } from "@/lib/calendar/ics";

/**
 * Calendar files for people with a private link or a code. The address holds
 * only a day and a time: no link, code or survey, so nothing here can say who
 * asked, and nothing is looked up or recorded. The words are fixed, so the
 * address can't be used to make an entry that says something else.
 */
export async function GET(request: Request, { params }: RouteContext<"/calendar/[file]">) {
  const { file } = await params;
  const query = new URL(request.url).searchParams;
  const on = calendarDay(query.get("on"));
  const at = query.get("at") ?? "";

  if (file === "survey-closes.ics" && on && /^([01]\d|2[0-3]):[0-5]\d$/.test(at)) {
    return calendarResponse(file, {
      key: `survey-closes|${on}|${at}`,
      on,
      title: `Survey closes at ${at}`,
      description: "Use the link in your email or the code on your card.",
    });
  }
  if (file === "check-in.ics" && on) {
    return calendarResponse(file, {
      key: `check-in|${on}`,
      on,
      title: "Development plan check-in",
      description: "Use the link in your email to open your plan.",
    });
  }
  return new Response("Not found", { status: 404 });
}
