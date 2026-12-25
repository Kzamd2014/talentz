/**
 * "Add to calendar" entries for practitioners and managers. Each one goes
 * through the same read as the page it sits on, so it can say no more than
 * that page: a person's name is their code in pseudonymous mode, and a
 * manager gets nothing they can't open. A 360's entry never says who it is
 * about, because colleagues can often see each other's calendars.
 *
 * An entry's id comes from what it is for, not its date, so adding it again
 * after a date moves can replace the old one in calendars that support it.
 */
import type { Db } from "@/db";
import type { CalendarEntry } from "@/lib/calendar/ics";
import type { CalendarKind } from "@/lib/calendar/kinds";
import { KIND_WORDS } from "@/lib/comms/validate";
import { dueOn } from "@/lib/training/stages";
import { getAssessment } from "./assessments";
import { getCommById } from "./change-comms";
import { getChange } from "./changes";
import { getPlan } from "./dev-plans";
import { getTeamPlan } from "./manager-plans";
import { getTraining } from "./training";
import { getManagerReview, getReview } from "./talent-reviews";
import { getTeamChange } from "./team-changes";

const DESCRIPTION = "Added from Talentz. If the date changes there, this entry won't change by itself.";

/** The day and time in a time zone the browser named. UTC, and said so, when it isn't a real one. */
function localTime(at: Date, timeZone: string) {
  const format = (zone: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );
  let parts: Record<string, string>;
  let suffix = "";
  try {
    parts = format(timeZone);
  } catch {
    parts = format("UTC");
    suffix = " UTC";
  }
  return { on: `${parts.year}-${parts.month}-${parts.day}`, at: `${parts.hour}:${parts.minute}${suffix}` };
}

const checkIn = (planId: string, plan: { checkInRhythm: string; nextCheckInOn: string | null; person: { name: string } } | null): CalendarEntry | null =>
  plan?.nextCheckInOn && plan.checkInRhythm !== "none"
    ? { key: `check-in|${planId}`, on: plan.nextCheckInOn, title: `Development plan check-in: ${plan.person.name}`, description: DESCRIPTION }
    : null;

const review = (row: { id: string; name: string; reviewOn: string; status: string } | null): CalendarEntry | null =>
  row?.status === "open" ? { key: `review|${row.id}`, on: row.reviewOn, title: `Talent review: ${row.name}`, description: DESCRIPTION } : null;

const goLive = (changeId: string, row: { name: string; goLiveDate: string | null } | null): CalendarEntry | null =>
  row?.goLiveDate ? { key: `go-live|${changeId}`, on: row.goLiveDate, title: `Go-live: ${row.name}`, description: DESCRIPTION } : null;

export async function practitionerEntry(db: Db, orgId: string, kind: CalendarKind, id: string, timeZone: string): Promise<CalendarEntry | null> {
  if (kind === "check-in") {
    const plan = await getPlan(db, orgId, id);
    return checkIn(id, plan?.status === "open" ? plan : null);
  }
  if (kind === "review") return review(await getReview(db, orgId, id));
  if (kind === "go-live") return goLive(id, await getChange(db, orgId, id));
  if (kind === "comms") {
    const comm = await getCommById(db, orgId, id);
    return comm?.onDate && !comm.doneOn ? { key: `comms|${id}`, on: comm.onDate, title: `${KIND_WORDS[comm.kind]}: ${comm.title}`, description: DESCRIPTION } : null;
  }
  if (kind === "training") {
    const program = await getTraining(db, orgId, id);
    return program ? { key: `training|${id}`, on: dueOn("later", program), title: `Send the later survey: ${program.name}`, description: DESCRIPTION } : null;
  }
  const survey = await getAssessment(db, orgId, id);
  if (!survey?.closeAt || survey.status === "closed") return null;
  const closes = localTime(survey.closeAt, timeZone);
  return {
    key: `survey|${id}`,
    on: closes.on,
    title: survey.kind === "feedback_360" ? `360 feedback closes at ${closes.at}` : `Survey closes at ${closes.at}: ${survey.name}`,
    description: DESCRIPTION,
  };
}

export async function managerEntry(db: Db, orgId: string, userId: string, kind: CalendarKind, id: string): Promise<CalendarEntry | null> {
  if (kind === "check-in") return checkIn(id, await getTeamPlan(db, orgId, userId, id));
  if (kind === "review") return review(await getManagerReview(db, orgId, userId, id));
  if (kind === "go-live") return goLive(id, await getTeamChange(db, orgId, userId, id));
  // Managers never see a survey that is still open, training programs, or a change's messages and training.
  return null;
}
