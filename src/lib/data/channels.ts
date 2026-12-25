/**
 * Optional Slack or Teams channel messages (Release 5, docs/release-5-plan.md).
 *
 * - An owner pastes an incoming webhook address for the team channel and,
 *   optionally, one for practitioners' own notices. Both are stored
 *   encrypted (as the AI key is) and never shown again in full.
 * - Team channel: survey opening, reminders and "closing soon", only for
 *   surveys where a practitioner ticked "Also remind in the team channel".
 * - Practitioners' channel: a survey closed (and whether results are ready),
 *   and development plan check-ins due. No counts, never names.
 * - Messages never carry a link, an access code, a name or a figure
 *   (src/lib/channels/messages.ts checks every one before it goes).
 * - A failed post is noted in the activity record and never stops email.
 * - Off in demo mode.
 */
import { and, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { activity, assessment, invite, organization, person } from "@/db/schema";
import { decryptSecret, encryptSecret } from "@/lib/ai/crypto";
import { practitionerNotice, type TeamMessageKind, teamMessage } from "@/lib/channels/messages";
import { type ChannelKind, checkWebhookUrl, maskWebhookUrl, type PostResult, postToChannel, WEBHOOK_HELP } from "@/lib/channels/webhook";
import { isDemo } from "@/lib/demo";
import { hashCode } from "@/lib/invites/code";
import { passesFloor } from "@/lib/privacy/floor";
import { countResponses } from "./response-data";

export type ChannelSettingsView = {
  kind: ChannelKind | null;
  /** A masked address, or null when not set. */
  team: string | null;
  practitioners: string | null;
};

type Row = { kind: ChannelKind | null; team: string | null; practitioners: string | null; orgName: string };

async function readRow(db: Db, orgId: string): Promise<Row | null> {
  const [row] = await db
    .select({
      kind: organization.channelKind,
      team: organization.channelWebhookEncrypted,
      practitioners: organization.practitionerWebhookEncrypted,
      orgName: organization.name,
    })
    .from(organization)
    .where(eq(organization.id, orgId));
  return row ?? null;
}

const readable = (stored: string | null) => (stored ? decryptSecret(stored) : null);

/** The settings as shown in Settings: the kind, and masked addresses only. */
export async function getChannelSettings(db: Db, orgId: string): Promise<ChannelSettingsView | null> {
  const row = await readRow(db, orgId);
  if (!row) return null;
  const mask = (stored: string | null) => {
    const plain = readable(stored);
    return plain ? maskWebhookUrl(plain) : null;
  };
  return { kind: row.kind, team: mask(row.team), practitioners: mask(row.practitioners) };
}

export type ChannelInput = {
  kind: string;
  /** A new address, or empty to keep the saved one. */
  team: string;
  practitioners: string;
  removeTeam?: boolean;
  removePractitioners?: boolean;
};

export type SaveChannelResult = { ok: true } | { ok: false; errors: Partial<Record<"kind" | "team" | "practitioners", string>> };

/** Save the channel settings. Callers check the user is an owner and not in the demo. */
export async function saveChannelSettings(db: Db, orgId: string, input: ChannelInput): Promise<SaveChannelResult | null> {
  const row = await readRow(db, orgId);
  if (!row) return null;
  if (input.kind === "none") {
    await db
      .update(organization)
      .set({ channelKind: null, channelWebhookEncrypted: null, practitionerWebhookEncrypted: null })
      .where(eq(organization.id, orgId));
    return { ok: true };
  }
  if (input.kind !== "slack" && input.kind !== "teams") return { ok: false, errors: { kind: "Choose Slack or Teams." } };
  const kind = input.kind;
  const errors: Partial<Record<"team" | "practitioners", string>> = {};
  const next = (field: "team" | "practitioners", value: string, remove?: boolean): string | null => {
    if (remove) return null;
    if (!value.trim()) {
      // Keep a saved address only if it still fits the chosen service.
      const saved = readable(row[field]);
      if (saved && !checkWebhookUrl(kind, saved)) errors[field] = `${WEBHOOK_HELP[kind]} Paste a new one.`;
      return row[field];
    }
    const url = checkWebhookUrl(kind, value);
    if (!url) {
      errors[field] = WEBHOOK_HELP[kind];
      return null;
    }
    return encryptSecret(url);
  };
  const team = next("team", input.team, input.removeTeam);
  const practitioners = next("practitioners", input.practitioners, input.removePractitioners);
  if (Object.keys(errors).length) return { ok: false, errors };
  await db
    .update(organization)
    .set({ channelKind: kind, channelWebhookEncrypted: team, practitionerWebhookEncrypted: practitioners })
    .where(eq(organization.id, orgId));
  return { ok: true };
}

type Target = "team" | "practitioners";

async function noteFailure(db: Db, orgId: string, target: Target) {
  try {
    await db.insert(activity).values({
      organizationId: orgId,
      userId: null,
      actorEmail: "Talentz",
      action: "channel_post_failed",
      subject: target === "team" ? "team channel" : "practitioners' channel",
    });
  } catch (error) {
    console.error("Could not record a failed channel post", error instanceof Error ? error.message : error);
  }
}

type Poster = typeof postToChannel;

/** Post to one of the organization's channels, if set. Failures are noted, never thrown. */
async function post(db: Db, orgId: string, target: Target, text: string, poster: Poster): Promise<PostResult | null> {
  if (isDemo()) return null;
  let result: PostResult;
  try {
    const row = await readRow(db, orgId);
    const address = row?.kind ? readable(target === "team" ? row.team : row.practitioners) : null;
    if (!row?.kind || !address) return null;
    result = await poster(row.kind, address, text);
  } catch (error) {
    result = { ok: false, error: error instanceof Error ? error.message : "failed" };
  }
  if (!result.ok) {
    console.error("Channel post failed", result.error);
    await noteFailure(db, orgId, target);
  }
  return result;
}

/**
 * A name with any of the organization's real access codes taken out. The
 * pure check in messages.ts can't tell a code without digits from a word
 * ("ENGAGEMENT"), so every 10-character run of the name is looked up
 * against stored code hashes; on a match the whole name is dropped.
 */
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A name with the organization's people's names taken out (each part of 3
 * letters or more, whole words, any case), so a survey called "Pulse for
 * Jordan Lee's team" never posts Jordan's name to a channel.
 */
async function withoutPeople(db: Db, orgId: string, name: string): Promise<string> {
  const rows = await db.select({ name: person.name }).from(person).where(eq(person.orgId, orgId));
  const parts = [...new Set(rows.flatMap((r) => r.name.split(/[^\p{L}'-]+/u)).map((w) => w.replace(/'s$/i, "")).filter((w) => w.length >= 3))];
  if (!parts.length) return name;
  const pattern = new RegExp(`(?<![\\p{L}])(?:${parts.map(escapeRe).join("|")})(?![\\p{L}])`, "giu");
  return name.replace(pattern, "someone");
}

async function withoutRealCodes(db: Db, orgId: string, name: string): Promise<string> {
  const chars = name.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 200);
  const hashes = new Set<string>();
  for (let i = 0; i + 10 <= chars.length; i++) {
    const h = hashCode(chars.slice(i, i + 10));
    if (h) hashes.add(h);
  }
  if (hashes.size === 0) return name;
  const [hit] = await db
    .select({ id: invite.id })
    .from(invite)
    .innerJoin(assessment, eq(assessment.id, invite.assessmentId))
    .where(and(eq(assessment.orgId, orgId), eq(invite.kind, "code"), inArray(invite.tokenHash, [...hashes])))
    .limit(1);
  return hit ? "a survey" : name;
}

/** A test message, from Settings. */
export async function sendTestMessage(db: Db, orgId: string, target: Target, poster: Poster = postToChannel): Promise<PostResult | null> {
  const text =
    target === "team"
      ? "Talentz is connected. Survey reminders will appear here when a practitioner turns them on. They never include links, codes or names."
      : "Talentz is connected. Notices for practitioners, such as a survey closing, will appear here.";
  return post(db, orgId, target, text, poster);
}

/** Turn team channel reminders on or off for one survey. */
export async function setChannelReminders(db: Db, orgId: string, assessmentId: string, on: boolean): Promise<boolean> {
  const updated = await db
    .update(assessment)
    .set({ channelReminders: on })
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "survey"), eq(assessment.ongoing, false)))
    .returning({ id: assessment.id });
  return updated.length > 0;
}

type Owned = { name: string; closeAt: Date | null; channelReminders: boolean; kind: string; orgName: string };

async function ownedSurvey(db: Db, orgId: string, assessmentId: string): Promise<Owned | null> {
  const [row] = await db
    .select({
      name: assessment.name,
      closeAt: assessment.closeAt,
      channelReminders: assessment.channelReminders,
      kind: assessment.kind,
      orgName: organization.name,
    })
    .from(assessment)
    .innerJoin(organization, eq(organization.id, assessment.orgId))
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!row) return null;
  return {
    ...row,
    name: await withoutPeople(db, orgId, await withoutRealCodes(db, orgId, row.name)),
    orgName: await withoutPeople(db, orgId, await withoutRealCodes(db, orgId, row.orgName)),
  };
}

/** The message a survey would post, for the preview. Null if it isn't a team survey. */
export async function previewTeamMessage(db: Db, orgId: string, assessmentId: string, kind: TeamMessageKind, timeZone = "UTC") {
  const a = await ownedSurvey(db, orgId, assessmentId);
  if (!a || a.kind !== "survey") return null;
  return teamMessage(kind, { orgName: a.orgName, surveyName: a.name, closeAt: a.closeAt, timeZone });
}

/** Post a survey's team message, if its reminders are on and a team channel is set. */
export async function postTeamMessage(
  db: Db,
  orgId: string,
  assessmentId: string,
  kind: TeamMessageKind,
  timeZone = "UTC",
  poster: Poster = postToChannel,
): Promise<PostResult | null> {
  const a = await ownedSurvey(db, orgId, assessmentId);
  if (!a || a.kind !== "survey" || !a.channelReminders) return null;
  return post(db, orgId, "team", teamMessage(kind, { orgName: a.orgName, surveyName: a.name, closeAt: a.closeAt, timeZone }), poster);
}

/**
 * Tell practitioners a survey closed: once, on its first close. A reopen
 * doesn't announce again, so closing and reopening can't be used to show a
 * wider channel roughly when the 5th response came in.
 */
export async function postClosedNotice(db: Db, orgId: string, assessmentId: string, poster: Poster = postToChannel) {
  const [claimed] = await db
    .update(assessment)
    .set({ channelClosedNoticeAt: new Date() })
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId), eq(assessment.kind, "survey"), isNull(assessment.channelClosedNoticeAt)))
    .returning({ name: assessment.name });
  if (!claimed) return null;
  claimed.name = await withoutPeople(db, orgId, await withoutRealCodes(db, orgId, claimed.name));
  const resultsReady = passesFloor(await countResponses(db, assessmentId));
  return post(db, orgId, "practitioners", practitionerNotice("closed", { surveyName: claimed.name, resultsReady }), poster);
}

/** Reopening: "closing soon" may go again (for a new close date). The closed notice stays once-only. */
export async function resetChannelNotices(db: Db, orgId: string, assessmentId: string) {
  await db
    .update(assessment)
    .set({ channelClosingSoonAt: null })
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
}

/** Tell practitioners check-ins are due (no count), from the daily reminder job. */
export async function postCheckInsNotice(db: Db, orgId: string, due: number, poster: Poster = postToChannel) {
  if (due < 1) return null;
  return post(db, orgId, "practitioners", practitionerNotice("check-ins"), poster);
}

const DAY = 86_400_000;

/**
 * The daily job: "closing soon" to team channels for surveys closing within
 * the next day, and "closed" notices for surveys whose close date passed.
 * Each goes once. Nothing in demo mode.
 */
export async function runChannelNotices(db: Db, now = new Date(), poster: Poster = postToChannel) {
  const totals = { closingSoon: 0, closed: 0 };
  if (isDemo()) return totals;
  const withChannel = sql`exists (select 1 from ${organization} o where o.id = ${assessment.orgId} and o.channel_kind is not null)`;
  const soon = await db
    .select({ id: assessment.id, orgId: assessment.orgId })
    .from(assessment)
    .where(
      and(
        eq(assessment.kind, "survey"),
        eq(assessment.status, "open"),
        eq(assessment.channelReminders, true),
        isNull(assessment.channelClosingSoonAt),
        isNotNull(assessment.closeAt),
        gt(assessment.closeAt, now),
        lte(assessment.closeAt, new Date(now.getTime() + DAY)),
        withChannel,
      ),
    );
  for (const a of soon) {
    const [claimed] = await db
      .update(assessment)
      .set({ channelClosingSoonAt: now })
      .where(and(eq(assessment.id, a.id), isNull(assessment.channelClosingSoonAt)))
      .returning({ id: assessment.id });
    if (!claimed) continue;
    await postTeamMessage(db, a.orgId, a.id, "closing-soon", "UTC", poster);
    totals.closingSoon += 1;
  }
  const closed = await db
    .select({ id: assessment.id, orgId: assessment.orgId })
    .from(assessment)
    .where(
      and(
        eq(assessment.kind, "survey"),
        isNull(assessment.channelClosedNoticeAt),
        or(eq(assessment.status, "closed"), and(eq(assessment.status, "open"), isNotNull(assessment.closeAt), lte(assessment.closeAt, now))),
        // Only surveys that closed recently: never a backlog of old ones the day the channel is set up.
        sql`coalesce(${assessment.resultsFrozenAt}, ${assessment.closeAt}, now()) > ${new Date(now.getTime() - 2 * DAY).toISOString()}::timestamptz`,
        withChannel,
      ),
    );
  for (const a of closed) {
    if (await postClosedNotice(db, a.orgId, a.id, poster)) totals.closed += 1;
  }
  return totals;
}
