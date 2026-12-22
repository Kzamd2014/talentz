/**
 * Read-only links to the impact dashboard, for leaders (Release 5 task 7).
 *
 * - A link is a 32-byte random token shown once; only its SHA-256 hash is
 *   stored, as with report links. An unknown, expired or turned-off link gets
 *   the same "unavailable" answer.
 * - The figures are fixed when the link is made (`content`), so a leader who
 *   opens it twice, or opens two links, sees the same figures each time: never
 *   live ones. They come only from getImpact, which reads frozen snapshots
 *   that already kept the 5-response floor and the subtraction rule, and a
 *   group's figures only from rounds that showed that group.
 * - For a shared audience, only surveys, readiness, adoption and (with 5 or
 *   more key roles) bench strength are kept. 360 cohorts are left out: a
 *   leader who knows some of a cohort's 360s (their own, or reports shared
 *   with them) could subtract them. Talent reviews are left out: their share
 *   is worked out from placements, which change when someone is removed, so
 *   two links made at different times could show one person's placement.
 *   Every internal id and dashboard link is left out too. Impact figures
 *   name no people, so pseudonymous mode has nothing more to hide; the link
 *   never shows who made it.
 */
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { impactShare, organization } from "@/db/schema";
import { periodFor, periodStart } from "@/lib/impact/periods";
import { hasChange } from "@/lib/impact/wording";
import { hashToken, looksLikeToken, newToken } from "@/lib/invites/token";
import { passesFloor } from "@/lib/privacy/floor";
import { getImpact, type Impact, type ImpactSeries } from "./impact";
import { MAX_LABEL, MAX_LIVE_SHARES, SHARE_DAYS } from "./share-limits";
import { isLive } from "./shares";

/** Don't count a visit more often than this per link. */
const OPENED_EVERY_MS = 60_000;
const CONTENT_VERSION = 1;

export type ImpactShareSummary = {
  id: string;
  label: string;
  filterText: string;
  createdAt: Date;
  expiresAt: Date;
  turnedOffAt: Date | null;
  lastOpenedAt: Date | null;
  views: number;
};

export type ImpactShareInput = { label: string; days: number; period: string; changeId: string | null; group: string | null };

export type CreateImpactShareResult =
  | { ok: true; id: string; token: string; expiresAt: Date }
  | { ok: false; reason: "label" | "days" | "too-many" | "nothing" };

/** The figures a link may carry: no 360 cohorts or talent reviews, bench strength only with 5 or more key roles, no ids or links. */
export function forSharing(impact: Pick<Impact, "series" | "hidden">): { series: ImpactSeries[]; hidden: number } {
  const series: ImpactSeries[] = [];
  for (const [i, s] of impact.series.entries()) {
    if (s.kind === "cohort" || s.kind === "review") continue;
    if (s.kind === "bench" && !passesFloor(s.target ?? 0)) continue;
    const points = s.points.map((p, j) => ({ sourceId: `${i}-${j}`, label: p.label, at: p.at, value: p.value }));
    if (points.length === 0) continue;
    series.push({
      key: `${s.kind}-${i}`,
      kind: s.kind,
      title: s.title,
      unit: s.unit,
      href: "",
      changeId: null,
      target: s.target,
      ...(s.valueUnit !== undefined ? { valueUnit: s.valueUnit } : {}),
      ...(s.noSuccessor !== undefined ? { noSuccessor: s.noSuccessor } : {}),
      points,
      ...(s.parts
        ? { parts: s.parts.map((part) => ({ name: part.name, points: part.points.map((p, j) => ({ sourceId: `${i}-${j}`, label: p.label, at: p.at, value: p.value })) })) }
        : {}),
    });
  }
  return { series, hidden: impact.hidden };
}

/** Make a link to the impact figures as they are now, for the chosen period, change and group. */
export async function createImpactShare(
  db: Db,
  orgId: string,
  userId: string | null,
  input: ImpactShareInput,
  now = new Date(),
): Promise<CreateImpactShareResult> {
  const label = input.label.trim().replace(/\s+/g, " ");
  if (!label || label.length > MAX_LABEL) return { ok: false, reason: "label" };
  if (!(SHARE_DAYS as readonly number[]).includes(input.days)) return { ok: false, reason: "days" };

  const live = (await listImpactShares(db, orgId)).filter((s) => isLive(s, now));
  if (live.length >= MAX_LIVE_SHARES) return { ok: false, reason: "too-many" };

  const period = periodFor(input.period);
  const impact = await getImpact(db, orgId, { from: periodStart(period.months, now), changeId: input.changeId, group: input.group });
  const shared = forSharing(impact);
  // A link is for showing change, so it needs two rounds of something.
  if (!shared.series.some(hasChange)) return { ok: false, reason: "nothing" };
  const changeName = impact.changes.find((c) => c.id === input.changeId)?.name;
  const group = input.group && impact.groups.includes(input.group) ? input.group : null;
  const filterText = [period.label, changeName ?? "All change projects", group ?? "Everyone"].join(" · ");

  const token = newToken();
  const expiresAt = new Date(now.getTime() + input.days * 86_400_000);
  const [row] = await db
    .insert(impactShare)
    .values({
      orgId,
      tokenHash: hashToken(token),
      label,
      filterText,
      content: { version: CONTENT_VERSION, ...shared },
      createdBy: userId,
      createdAt: now,
      expiresAt,
    })
    .returning({ id: impactShare.id });
  return { ok: true, id: row.id, token, expiresAt };
}

/** The organization's impact links, newest first. Never includes the hash or the figures. */
export async function listImpactShares(db: Db, orgId: string): Promise<ImpactShareSummary[]> {
  return db
    .select({
      id: impactShare.id,
      label: impactShare.label,
      filterText: impactShare.filterText,
      createdAt: impactShare.createdAt,
      expiresAt: impactShare.expiresAt,
      turnedOffAt: impactShare.turnedOffAt,
      lastOpenedAt: impactShare.lastOpenedAt,
      views: impactShare.views,
    })
    .from(impactShare)
    .where(eq(impactShare.orgId, orgId))
    .orderBy(desc(impactShare.createdAt), desc(impactShare.id));
}

/** Turn a link off for good. Returns false when there is no such working link in this organization. */
export async function turnOffImpactShare(db: Db, orgId: string, shareId: string): Promise<{ ok: boolean; label?: string }> {
  const [row] = await db
    .update(impactShare)
    .set({ turnedOffAt: new Date() })
    .where(and(eq(impactShare.orgId, orgId), eq(impactShare.id, shareId), isNull(impactShare.turnedOffAt)))
    .returning({ label: impactShare.label });
  return row ? { ok: true, label: row.label } : { ok: false };
}

export type SharedImpact =
  | { state: "unavailable" }
  | {
      state: "ready";
      orgName: string;
      filterText: string;
      sharedAt: string;
      expiresAt: string;
      series: ImpactSeries[];
      hidden: number;
    };

/** What a link shows: the figures saved when it was made. Counts the visit. */
export async function getSharedImpact(db: Db, token: string, now = new Date()): Promise<SharedImpact> {
  if (!looksLikeToken(token)) return { state: "unavailable" };
  const [share] = await db
    .select({
      id: impactShare.id,
      expiresAt: impactShare.expiresAt,
      turnedOffAt: impactShare.turnedOffAt,
      createdAt: impactShare.createdAt,
      filterText: impactShare.filterText,
      content: impactShare.content,
      orgName: organization.name,
    })
    .from(impactShare)
    .innerJoin(organization, eq(organization.id, impactShare.orgId))
    .where(eq(impactShare.tokenHash, hashToken(token)));
  if (!share || !isLive(share, now)) return { state: "unavailable" };
  const content = share.content as { version?: number; series?: ImpactSeries[]; hidden?: number };
  if (content.version !== CONTENT_VERSION || !Array.isArray(content.series)) return { state: "unavailable" };

  await db
    .update(impactShare)
    .set({ lastOpenedAt: now, views: sql`${impactShare.views} + 1` })
    .where(
      and(
        eq(impactShare.id, share.id),
        or(isNull(impactShare.lastOpenedAt), lt(impactShare.lastOpenedAt, new Date(now.getTime() - OPENED_EVERY_MS))),
      ),
    );

  return {
    state: "ready",
    orgName: share.orgName,
    filterText: share.filterText,
    sharedAt: share.createdAt.toISOString(),
    expiresAt: share.expiresAt.toISOString(),
    series: content.series,
    hidden: content.hidden ?? 0,
  };
}
