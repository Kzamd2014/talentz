import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { PLACEMENT_LIMITS } from "@/lib/report/limits";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { ListFinder, ListPages, ListRange } from "@/components/list-finder";
import { PageSkeleton } from "@/components/page-skeleton";
import { CalibrationLog } from "@/components/reviews/calibration-log";
import { placementText } from "@/components/reviews/levels";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listMoves } from "@/lib/data/calibration";
import { getReview } from "@/lib/data/talent-reviews";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { isUuid } from "@/lib/ids";
import { pageOf, type Query } from "@/lib/paging";
import { AcceptProposal, AddJoiners, CloseReview } from "../review-controls";
import { PractitionerPlacementForm } from "./placement-row";

export const metadata: Metadata = { title: "Talent review · Talentz" };

/** Each person has a form, so a page holds few of them. */
const PAGE = 25;
/** Name the teams up to this many, then count them. */
const NAMED_TEAMS = 10;
const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const when = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

export default function ReviewPage({ params, searchParams }: PageProps<"/dashboard/reviews/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Review params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Review({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  const query = await searchParams;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const review = await getReview(getDb(), practitioner.orgId, id);
  if (!review) notFound();
  const moves = await listMoves(getDb(), practitioner.orgId, id);
  const open = review.status === "open";
  const placed = review.placements.filter((p) => p.performance && p.potential).length;
  const list = pageOf(review.placements, query, PAGE, (p) => [p.person, p.team]);
  const at = { list, path: `/dashboard/reviews/${review.id}` };
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <BackLink href="/dashboard/reviews">Talent reviews</BackLink>
        <h1 className="text-3xl font-semibold">{review.name}</h1>
        <p className="text-muted-foreground" data-testid="review-summary">
          {when(review.reviewOn)} · {review.teams.length > NAMED_TEAMS ? `${review.teams.length} teams` : review.teams.map((t) => t.name).join(", ") || "No teams"} ·{" "}
          {placed.toLocaleString("en")} of {review.placements.length.toLocaleString("en")} placed
          {review.previous ? (
            <>
              {" "}
              · Started from{" "}
              <Link href={`/dashboard/reviews/${review.previous.id}`} className={linkClass}>
                {review.previous.name}
              </Link>
            </>
          ) : null}
        </p>
        <p id="review-status" tabIndex={-1} className="text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring" data-testid="review-status">
          {open ? "Open: managers of these teams can propose placements for their own people." : `Closed on ${review.closedAt?.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}. Placements are locked.`}
        </p>
        {open && review.reviewOn >= isoDay(new Date()) ? (
          <AddToCalendar href={`/dashboard/calendar/review/${review.id}`} label="Add review date to calendar" mayChange />
        ) : null}
        <p className="max-w-3xl text-sm text-muted-foreground" data-testid="placement-limits">{PLACEMENT_LIMITS}</p>
        {review.placements.length ? (
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            <Link href={`/dashboard/reviews/${review.id}/grid`} className={`inline-block py-1 text-sm font-medium ${linkClass}`}>
              See the 9-box grid and report
            </Link>
            {open ? (
              <Link href={`/dashboard/reviews/${review.id}/calibrate`} className={`inline-block py-1 text-sm font-medium ${linkClass}`}>
                Run a calibration meeting
              </Link>
            ) : null}
            <Link href={`/dashboard/reviews/${review.id}/fairness`} className={`inline-block py-1 text-sm font-medium ${linkClass}`}>
              Fairness check
            </Link>
          </p>
        ) : null}
      </div>

      {review.placements.length ? (
        <section aria-labelledby="placements-heading" className="space-y-4">
        <h2 id="placements-heading" className="text-xl font-semibold">
          Placements
        </h2>
        <ListFinder {...at} label="Find a person or team" />
        <ListRange list={list} />
        <ul className="space-y-4" data-testid="placements">
          {list.rows.map((p) => (
            <li key={p.personId} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">{p.person}</h3>
                <span className="text-sm text-muted-foreground">{p.team ?? "No team"}</span>
              </div>
              {p.previous ? (
                <p className="text-sm text-muted-foreground">Last review: {placementText(p.previous)}</p>
              ) : null}
              {p.proposal ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary/60 px-4 py-3 text-sm" data-testid={`proposal-${p.personId}`}>
                  <p>
                    Manager proposed: <span className="font-medium">{placementText(p.proposal)}</span>
                    {p.proposal.note ? <> · &ldquo;{p.proposal.note}&rdquo;</> : null}
                  </p>
                  {open ? <AcceptProposal reviewId={review.id} personId={p.personId} person={p.person} /> : null}
                </div>
              ) : null}
              {open ? (
                <PractitionerPlacementForm
                  reviewId={review.id}
                  personId={p.personId}
                  person={p.person}
                  values={{ performance: p.performance, potential: p.potential, note: p.note }}
                />
              ) : (
                <p className="text-sm">
                  <span className="font-medium">{placementText(p)}</span>
                  {p.note ? <> · {p.note}</> : null}
                </p>
              )}
            </li>
          ))}
        </ul>
        <ListPages {...at} label="Pages of placements" />
        </section>
      ) : (
        <p className="text-sm">No one is on these teams yet.</p>
      )}

      {moves.length ? (
        <section aria-labelledby="review-log-heading" className="space-y-3">
          <h2 id="review-log-heading" className="text-xl font-semibold">
            Calibration log
          </h2>
          <CalibrationLog moves={moves} />
        </section>
      ) : null}

      {open ? (
        <section aria-labelledby="review-actions-heading" className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
          <h2 id="review-actions-heading" className="font-semibold">
            When you&apos;re done
          </h2>
          <AddJoiners reviewId={review.id} />
          <CloseReview reviewId={review.id} />
        </section>
      ) : null}
    </div>
  );
}
