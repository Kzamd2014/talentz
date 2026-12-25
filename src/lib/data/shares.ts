/**
 * Read-only share links to a report, for leaders (docs/reports-plan.md, tasks 3-4).
 *
 * - Like survey links, a link is a 32-byte random token shown once; only its
 *   SHA-256 hash is stored.
 * - A link works until it expires or is turned off. An unknown, expired or
 *   turned-off link gets the same "unavailable" answer, saying nothing more.
 * - Figures come only through getResults (and getComparison, which also uses
 *   it), so the 5-response floor and the group rules hold. They are built
 *   field by field: comments, AI quotes and summaries, statement text, invite
 *   details and the stakeholder map are never in them.
 * - Figures move in steps of 5 or more responses (report_share_snapshot), in
 *   total and in every group, one version per assessment for all its links. A leader who keeps the page
 *   open, or opens two links, can't compare readings to work out the latest
 *   person's answers. Below the floor only "fewer than 5" is said, not the
 *   count, so readings don't show when each person answered either.
 * - Themes show their count only when it is 5 or more.
 */
import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, organization, reportShare, reportShareSnapshot } from "@/db/schema";
import { hashToken, looksLikeToken, newToken } from "@/lib/invites/token";
import { detailForLeaders } from "@/lib/plan/leaders";
import { reportSummary, type SummaryPart } from "@/lib/report/summary";
import { countFor, enoughNewToRepublish, mayReplace } from "@/lib/privacy/floor";
import type { ExtraFigure } from "@/lib/privacy/extras";
import { byLargestGap } from "@/lib/scoring/score";
import { getAiThemes } from "./ai";
import { getSavedPlan } from "./plan";
import { getComparison } from "./reruns";
import { usesPublishedQuestions } from "./question-source";
import { getResults, type Results } from "./results";

import { MAX_LABEL, MAX_LIVE_SHARES, SHARE_DAYS } from "./share-limits";

export { DEFAULT_SHARE_DAYS, MAX_LABEL, MAX_LIVE_SHARES, SHARE_DAYS } from "./share-limits";
/** Don't write "last opened" more often than this per link. */
const OPENED_EVERY_MS = 60_000;

export type ShareSummary = {
  id: string;
  label: string;
  createdAt: Date;
  expiresAt: Date;
  turnedOffAt: Date | null;
  lastOpenedAt: Date | null;
};

export type CreateShareResult =
  | { ok: true; id: string; token: string; expiresAt: Date }
  | { ok: false; reason: "not-found" | "draft" | "label" | "days" | "too-many" };

export async function createShare(
  db: Db,
  orgId: string,
  userId: string | null,
  assessmentId: string,
  input: { label: string; days: number },
  now = new Date(),
): Promise<CreateShareResult> {
  const label = input.label.trim().replace(/\s+/g, " ");
  if (!label || label.length > MAX_LABEL) return { ok: false, reason: "label" };
  if (!(SHARE_DAYS as readonly number[]).includes(input.days)) return { ok: false, reason: "days" };

  const [owned] = await db
    .select({ status: assessment.status })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!owned) return { ok: false, reason: "not-found" };
  if (owned.status === "draft") return { ok: false, reason: "draft" };

  const live = (await listShares(db, orgId, assessmentId)).filter((s) => isLive(s, now));
  if (live.length >= MAX_LIVE_SHARES) return { ok: false, reason: "too-many" };

  const token = newToken();
  const expiresAt = new Date(now.getTime() + input.days * 24 * 60 * 60 * 1000);
  const [row] = await db
    .insert(reportShare)
    .values({ orgId, assessmentId, tokenHash: hashToken(token), label, createdBy: userId, expiresAt })
    .returning({ id: reportShare.id });
  return { ok: true, id: row.id, token, expiresAt };
}

export const isLive = (s: { expiresAt: Date; turnedOffAt: Date | null }, now = new Date()) =>
  !s.turnedOffAt && s.expiresAt > now;

/** Links for one assessment, newest first. Never includes the hash. */
export async function listShares(db: Db, orgId: string, assessmentId: string): Promise<ShareSummary[]> {
  return db
    .select({
      id: reportShare.id,
      label: reportShare.label,
      createdAt: reportShare.createdAt,
      expiresAt: reportShare.expiresAt,
      turnedOffAt: reportShare.turnedOffAt,
      lastOpenedAt: reportShare.lastOpenedAt,
    })
    .from(reportShare)
    .where(and(eq(reportShare.orgId, orgId), eq(reportShare.assessmentId, assessmentId)))
    .orderBy(desc(reportShare.createdAt), desc(reportShare.id));
}

/** Turn a link off for good. Returns false when there is no such link in this organization. */
export async function turnOffShare(db: Db, orgId: string, assessmentId: string, shareId: string): Promise<boolean> {
  const [row] = await db
    .update(reportShare)
    .set({ turnedOffAt: new Date() })
    .where(
      and(
        eq(reportShare.orgId, orgId),
        eq(reportShare.assessmentId, assessmentId),
        eq(reportShare.id, shareId),
        isNull(reportShare.turnedOffAt),
      ),
    )
    .returning({ id: reportShare.id });
  return Boolean(row);
}

type Figure = number | null;

/** The figures a share link shows, as published in a snapshot. */
export type SharedFigures = {
  name: string;
  label: "competency" | "theme" | "section";
  round: number;
  responses: number;
  overall: Figure;
  summary: SummaryPart[];
  sections: { name: string; target: Figure; mean: Figure; gap: Figure }[];
  /** Largest gap first; only sections with a target. */
  gaps: { name: string; target: number; mean: number; gap: number }[];
  change:
    | { state: "none" }
    | { state: "withheld"; round: number }
    | {
        state: "ready";
        round: number;
        responses: number;
        overall: { before: Figure; after: Figure; change: Figure };
        rows: { name: string; before: Figure; after: Figure; change: Figure }[];
      };
  groups: { name: string; responses: number; sections: Record<string, Figure> }[];
  hiddenGroups: string[];
  /** Theme names, with how many comments fell under each when that is 5 or more (else null). Never the comments. */
  themes: { name: string; count: number | null }[];
};

export type SharedReport =
  | { state: "unavailable" }
  | { state: "locked"; orgName: string; name: string; needed: number; expiresAt: string; closed: boolean }
  | (SharedFigures & {
      state: "ready";
      orgName: string;
      plan: { title: string; detail?: string; owner?: string; due?: string }[];
      expiresAt: string;
      /** The survey has stopped taking answers. */
      closed: boolean;
      /** The survey still asks the published readiness questions word for word. */
      publishedQuestions: boolean;
      /** True when more responses have come in than the figures show yet. */
      behind: boolean;
      /**
       * Recommend scores and choice questions, as the results page shows them
       * now. Not part of the published version: they mostly appear when the
       * survey closes, when too few answers may have come in since for a new
       * version. Each person is in one set of them only (nextBatch).
       */
      extras: ExtraFigure[];
    });

/** The report behind a share link. */
export async function getSharedReport(db: Db, token: string, now = new Date()): Promise<SharedReport> {
  if (!looksLikeToken(token)) return { state: "unavailable" };
  const [share] = await db
    .select({
      id: reportShare.id,
      orgId: reportShare.orgId,
      assessmentId: reportShare.assessmentId,
      expiresAt: reportShare.expiresAt,
      turnedOffAt: reportShare.turnedOffAt,
      orgName: organization.name,
      round: assessment.round,
    })
    .from(reportShare)
    .innerJoin(organization, eq(organization.id, reportShare.orgId))
    // The assessment must still be in the link's organization.
    .innerJoin(assessment, and(eq(assessment.id, reportShare.assessmentId), eq(assessment.orgId, reportShare.orgId)))
    .where(eq(reportShare.tokenHash, hashToken(token)));
  if (!share || !isLive(share, now)) return { state: "unavailable" };

  await db
    .update(reportShare)
    .set({ lastOpenedAt: now })
    .where(
      and(
        eq(reportShare.id, share.id),
        or(isNull(reportShare.lastOpenedAt), lt(reportShare.lastOpenedAt, new Date(now.getTime() - OPENED_EVERY_MS))),
      ),
    );

  const { orgId, assessmentId } = share;
  const results = await getResults(db, orgId, assessmentId);
  const expiresAt = share.expiresAt.toISOString();
  if (results.state === "not-found") return { state: "unavailable" };
  const closed = Boolean(results.frozenAt);
  if (results.state === "locked") {
    return { state: "locked", orgName: share.orgName, name: results.name, needed: results.needed, expiresAt, closed };
  }

  // Publish new figures only once 5 or more responses have come in since the
  // last ones, and every group has moved by 0 or by 5 or more (mayReplace).
  // Otherwise the whole of the last version stays.
  const [published] = await db
    .select({ responses: reportShareSnapshot.responses, content: reportShareSnapshot.content })
    .from(reportShareSnapshot)
    .where(eq(reportShareSnapshot.assessmentId, assessmentId));
  if (!published || enoughNewToRepublish(results.responses - published.responses)) {
    const figures = await sharedFigures(db, orgId, assessmentId, share.round, results);
    if (!published) {
      await db
        .insert(reportShareSnapshot)
        .values({ assessmentId, responses: results.responses, content: figures })
        .onConflictDoNothing();
    } else if (mayReplace(figureCounts(published.content as unknown as SharedFigures), figureCounts(figures))) {
      await db
        .update(reportShareSnapshot)
        .set({ responses: results.responses, content: figures, publishedAt: now })
        // Two visitors at once: only replace the version that was checked.
        .where(
          and(
            eq(reportShareSnapshot.assessmentId, assessmentId),
            eq(reportShareSnapshot.responses, published.responses),
          ),
        );
    }
  }
  const [snapshot] = await db
    .select({ responses: reportShareSnapshot.responses, content: reportShareSnapshot.content })
    .from(reportShareSnapshot)
    .where(eq(reportShareSnapshot.assessmentId, assessmentId));
  const figures = snapshot.content as unknown as SharedFigures;

  const plan = await getSavedPlan(db, orgId, assessmentId);
  return {
    state: "ready",
    ...figures,
    // The practitioner may rename the assessment; the name isn't a figure.
    name: results.name,
    orgName: share.orgName,
    plan: (plan?.content.items ?? []).map((i) => ({
      title: i.title,
      ...(i.detail ? { detail: detailForLeaders(i.detail) } : {}),
      ...(i.owner ? { owner: i.owner } : {}),
      ...(i.due ? { due: i.due } : {}),
    })),
    expiresAt,
    closed,
    publishedQuestions: await usesPublishedQuestions(db, share.orgId, assessmentId),
    // Responses not yet in the page's own figures count too.
    extras: results.extras ?? [],
    behind: results.responses + (results.behind ?? 0) > snapshot.responses,
  };
}

const figureCounts = (f: SharedFigures) => ({
  total: f.responses,
  groups: new Map(f.groups.map((g) => [g.name, g.responses])),
});

/** The figures to publish, built field by field from guarded results. */
export async function sharedFigures(
  db: Db,
  orgId: string,
  assessmentId: string,
  round: number,
  results: Extract<Results, { state: "ready" }>,
): Promise<SharedFigures> {
  const [comparison, aiThemes] = await Promise.all([
    getComparison(db, orgId, assessmentId),
    getAiThemes(db, orgId, assessmentId, results.responses),
  ]);
  const comps = results.scores.competencies.filter((c) => c.items.length > 0);
  return {
    name: results.name,
    label: results.sectionLabel,
    round,
    responses: results.responses,
    overall: results.scores.overall.mean,
    summary: reportSummary({
      responses: results.responses,
      overall: results.scores.overall.mean,
      competencies: comps,
      label: results.sectionLabel,
      change: comparison.state === "ready" ? { by: comparison.overall.change, round: comparison.round } : null,
    }),
    sections: comps.map((c) => ({ name: c.name, target: c.target, mean: c.mean, gap: c.gap })),
    gaps: byLargestGap(comps).map((c) => ({ name: c.name, target: c.target!, mean: c.mean!, gap: c.gap! })),
    change:
      comparison.state === "ready"
        ? {
            state: "ready",
            round: comparison.round,
            responses: comparison.responses,
            overall: { before: comparison.overall.before, after: comparison.overall.after, change: comparison.overall.change },
            rows: comparison.rows.map((r) => ({ name: r.name, before: r.before, after: r.after, change: r.change })),
          }
        : comparison,
    groups: results.groups.flatMap((g) =>
      g.shown
        ? [
            {
              name: g.name,
              responses: g.scores.responses,
              sections: Object.fromEntries(
                g.scores.competencies.filter((c) => c.items.length > 0).map((c) => [c.name, c.mean]),
              ),
            },
          ]
        : [],
    ),
    hiddenGroups: results.groups.filter((g) => !g.shown).map((g) => g.name),
    themes: (aiThemes ?? results.themes).map((t) => ({
      name: t.name,
      count: countFor(t.count, "shared"),
    })),
  };
}
