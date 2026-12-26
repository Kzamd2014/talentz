"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { isUuid } from "@/lib/ids";
import { recordActivity, recordActivityOnce } from "@/lib/data/activity";
import { changeAssessmentStatus, getAssessment, setCloseDate, type StatusChange } from "@/lib/data/assessments";
import { postClosedNotice, postTeamMessage, resetChannelNotices } from "@/lib/data/channels";
import { addRaters } from "@/lib/data/feedback";
import { RATER_GROUP_LABELS } from "@/lib/feedback/groups";
import {
  addInvites,
  issueFirstLinks,
  removeUnsentInvite,
  type IssueResult,
} from "@/lib/data/invites";
import { peopleToInvite } from "@/lib/data/invite-people";
import { sendFirstLinks, sendReminders } from "@/lib/data/send-links";
import { isDemo } from "@/lib/demo";
import { MAX_PEOPLE_PER_IMPORT, parsePeople, type RowProblem } from "@/lib/invites/parse";
import { ONGOING_MAX_MONTHS } from "@/lib/survey/ongoing";
import { surveyUrl } from "@/lib/invites/token";

const MAX_CSV_BYTES = 2_000_000;
const paths = (id: string) => {
  revalidatePath(`/dashboard/assessments/${id}`);
  revalidatePath(`/dashboard/assessments/${id}/people`);
};

export type AddPeopleState = {
  ok?: boolean;
  error?: string;
  added?: number;
  invalid?: RowProblem[];
  duplicates?: RowProblem[];
  alreadyInvited?: string[];
  tooMany?: boolean;
  /** 360 raters that weren't added, with why. */
  refused?: { email: string; reason: string }[];
};

const REFUSED = {
  subject: "this is the person the 360 is about; they rate themselves on their own page",
  group: `needs a group: ${Object.values(RATER_GROUP_LABELS).join(", ")}`,
} as const;

/** Add people from the paste box and/or an uploaded CSV file. */
export async function addPeopleAction(
  assessmentId: string,
  _previous: AddPeopleState,
  formData: FormData,
): Promise<AddPeopleState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  const pasted = String(formData.get("pasted") ?? "");
  const file = formData.get("csv");
  let text = pasted;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CSV_BYTES) return { error: "That file is too big. Use a CSV under 2 MB." };
    text = `${pasted}\n${await file.text()}`;
  }
  if (!text.trim()) return { error: "Paste some email addresses or choose a CSV file." };

  const parsed = parsePeople(text);
  // A 360's raters need a group, and the person can't rate themselves here.
  const a = await getAssessment(getDb(), practitioner.orgId, assessmentId);
  const result =
    a?.kind === "feedback_360"
      ? await addRaters(getDb(), practitioner.orgId, assessmentId, parsed.people)
      : await addInvites(getDb(), practitioner.orgId, assessmentId, parsed.people);
  if (!result.ok) {
    return { error: result.reason === "closed" ? "This assessment is closed. Reopen it to add people." : "This assessment no longer exists." };
  }
  paths(assessmentId);
  return {
    ok: true,
    added: result.added,
    invalid: parsed.invalid,
    duplicates: parsed.duplicates,
    alreadyInvited: result.alreadyInvited,
    tooMany: parsed.tooMany,
    ...(result.refused?.length ? { refused: result.refused.map((r) => ({ email: r.email, reason: REFUSED[r.reason] })) } : {}),
  };
}

/** Add one team, or everyone, from the organization's people list. Team surveys only: a 360's raters need a rater group. */
export async function addFromPeopleListAction(assessmentId: string, _previous: AddPeopleState, formData: FormData): Promise<AddPeopleState> {
  const practitioner = await requirePractitioner();
  const chosen = String(formData.get("team") ?? "");
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  if (chosen !== "all" && !isUuid(chosen)) return { error: "Choose a team, or everyone." };
  const a = await getAssessment(getDb(), practitioner.orgId, assessmentId);
  if (!a || a.kind !== "survey" || a.ongoing) return { error: "People can't be added to this from the People list." };
  const people = await peopleToInvite(getDb(), practitioner.orgId, chosen === "all" ? null : chosen, formData.get("groups") === "on");
  if (!people.length) return { error: "There is nobody to add. The People list may have changed: reload the page and try again." };
  const result = await addInvites(getDb(), practitioner.orgId, assessmentId, people.slice(0, MAX_PEOPLE_PER_IMPORT));
  if (!result.ok) {
    return { error: result.reason === "closed" ? "This assessment is closed. Reopen it to add people." : "This assessment no longer exists." };
  }
  paths(assessmentId);
  return { ok: true, added: result.added, alreadyInvited: result.alreadyInvited, tooMany: people.length > MAX_PEOPLE_PER_IMPORT };
}

export async function removePersonAction(assessmentId: string, inviteId: string) {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId)) || !isUuid(String(inviteId))) return;
  await removeUnsentInvite(getDb(), practitioner.orgId, assessmentId, inviteId);
  paths(assessmentId);
}

export type SendState = {
  error?: string;
  sent?: number;
  failed?: number;
  /** People still to go: call again to carry on. */
  left?: number;
  /** Emails kept failing, so sending stopped early. */
  stopped?: boolean;
  /** For reminders, where the next call carries on. */
  next?: string;
  /** Only for "copy links" in the demo: the links, shown once. */
  links?: { email: string; url: string }[];
  reminder?: boolean;
};

const DEMO_NO_EMAIL: SendState = {
  error: "Emails are turned off in the demo. Use \"Copy links\" instead to try the survey yourself.",
};

function issueError(result: Extract<IssueResult, { ok: false }>): SendState {
  return {
    error:
      result.reason === "not-open"
        ? "Open the assessment first. Links can only be sent while it is open."
        : result.reason === "ongoing"
        ? "Ongoing surveys don't send reminders this way: with a few people on the list, it would show who has answered."
        : result.reason === "too-late"
        ? "Sending stopped for too long to carry on. Some people may not have had a reminder."
        : "This assessment no longer exists.",
  };
}

/** How long one call may go on starting emails, well inside any host's time limit. The page calls again until nobody is left. */
const SEND_FOR = 5_000;

/** Email private links to people who haven't had one yet. `again` when the page is carrying on. */
export async function sendInvitationsAction(assessmentId: string, timeZone: string, again = false): Promise<SendState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  if (isDemo()) return DEMO_NO_EMAIL;
  const result = await sendFirstLinks(getDb(), practitioner.orgId, assessmentId, { orgName: practitioner.orgName, timeZone, stopAt: Date.now() + SEND_FOR });
  if (!result.ok) return issueError(result);
  const { sent, failed, left, stopped } = result;
  // Once for the whole send, however many calls it takes. The browser says it is carrying on, so that is checked.
  if (sent > 0) await (again === true ? recordActivityOnce : recordActivity)(getDb(), practitioner, "invitations_sent", { assessmentId });
  // While more are to go, leave the page as it is: the list can be thousands long.
  if (!left || stopped) paths(assessmentId);
  return { sent, failed, left, stopped };
}

/**
 * Make private links to copy, for trying the survey in the demo. Outside the
 * demo links are only emailed: whoever holds someone's link can see whether
 * they answered and their unsent answers, and can answer as them.
 */
export async function copyLinksAction(assessmentId: string): Promise<SendState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  if (!isDemo()) return { error: "To keep answers private, links can only be emailed to each person." };
  const result = await issueFirstLinks(getDb(), practitioner.orgId, assessmentId);
  if (!result.ok) return issueError(result);
  if (result.links.length > 0) await recordActivity(getDb(), practitioner, "invitations_sent", { assessmentId });
  paths(assessmentId);
  return { links: result.links.map((l) => ({ email: l.email, url: surveyUrl(l.token) })) };
}

/** Remind people who haven't answered. Reports how many, never who. `from` is `next` from the call before. */
export async function sendRemindersAction(assessmentId: string, timeZone: string, from?: string): Promise<SendState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  if (isDemo()) return DEMO_NO_EMAIL;
  const first = typeof from !== "string" || !from;
  const result = await sendReminders(getDb(), practitioner.orgId, assessmentId, {
    orgName: practitioner.orgName,
    timeZone,
    stopAt: Date.now() + SEND_FOR,
    ...(first ? {} : { from }),
  });
  if (!result.ok) return issueError(result);
  const { sent, failed, left, stopped, next } = result;
  if (sent > 0) await (first ? recordActivity : recordActivityOnce)(getDb(), practitioner, "reminders_sent", { assessmentId });
  if (first) {
    // The team channel too, if this survey's channel reminders are on. Never blocks the emails.
    await postTeamMessage(getDb(), practitioner.orgId, assessmentId, "reminder", timeZone);
  }
  if (!left || stopped) paths(assessmentId);
  return { sent, failed, left, stopped, reminder: true, ...(left ? { next } : {}) };
}

export type StatusState = { error?: string };

export async function changeStatusAction(assessmentId: string, change: StatusChange, timeZone = "UTC"): Promise<StatusState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  const result = await changeAssessmentStatus(getDb(), practitioner.orgId, assessmentId, change);
  if (result === "ok") {
    const action = ({ open: "assessment_opened", close: "assessment_closed", reopen: "assessment_reopened" } as const)[change];
    if (action) await recordActivity(getDb(), practitioner, action, { assessmentId });
    // Slack or Teams, when set up: none of these can stop the change.
    if (change === "open") await postTeamMessage(getDb(), practitioner.orgId, assessmentId, "opening", String(timeZone));
    if (change === "close") await postClosedNotice(getDb(), practitioner.orgId, assessmentId);
    if (change === "reopen") await resetChannelNotices(getDb(), practitioner.orgId, assessmentId);
  }
  paths(assessmentId);
  revalidatePath(`/dashboard/assessments/${assessmentId}/questions`);
  revalidatePath("/dashboard");
  if (result === "no-questions") return { error: "Add at least one question before opening." };
  if (result === "not-allowed") return { error: "That can't be done right now. Reload the page." };
  if (result === "not-found") return { error: "This assessment no longer exists." };
  if (result === "scheduled") return { error: "This round opens by itself on its day. Change the day, or stop repeating it, on the Overview tab." };
  if (result === "ongoing") return { error: "An ongoing survey can't be reopened once it has closed. Run it again instead." };
  if (result === "data-deleted")
    return { error: REOPEN_AFTER_DELETE };
  return {};
}

const REOPEN_AFTER_DELETE =
  "This survey can't be reopened: its email addresses or comments were deleted, as set under How long data is kept in Settings. Run it again instead.";

/** Set the close date. The browser sends the exact moment (end of the chosen day, its time zone). */
export async function setCloseDateAction(assessmentId: string, isoOrEmpty: string): Promise<StatusState> {
  const practitioner = await requirePractitioner();
  if (!isUuid(String(assessmentId))) return { error: "This assessment no longer exists." };
  let closeAt: Date | null = null;
  if (isoOrEmpty) {
    closeAt = new Date(isoOrEmpty);
    if (Number.isNaN(closeAt.getTime())) return { error: "That date doesn't look right." };
    if (closeAt <= new Date()) return { error: "Choose a close date in the future." };
  }
  const result = await setCloseDate(getDb(), practitioner.orgId, assessmentId, closeAt);
  if (result === "not-found") return { error: "This assessment no longer exists." };
  if (result === "data-deleted") return { error: REOPEN_AFTER_DELETE };
  if (result === "ongoing-closed") return { error: "This survey has closed, so its close date can't change. Run it again instead." };
  if (result === "ongoing-needs-date") return { error: `An ongoing survey needs a close date within ${ONGOING_MAX_MONTHS} months of when it was made.` };
  paths(assessmentId);
  return {};
}

