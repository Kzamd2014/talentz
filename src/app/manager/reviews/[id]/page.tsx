import type { Metadata } from "next";
import { PLACEMENT_LIMITS } from "@/lib/report/limits";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { PageSkeleton } from "@/components/page-skeleton";
import { placementText } from "@/components/reviews/levels";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getManagerReview } from "@/lib/data/talent-reviews";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { isUuid } from "@/lib/ids";
import { ProposalForm } from "./proposal-form";

export const metadata: Metadata = { title: "Talent review · Talentz" };

const when = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

export default function ManagerReviewPage({ params }: PageProps<"/manager/reviews/[id]">) {
  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/manager" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>Your teams
        </Link>
      </p>
      <Suspense fallback={<PageSkeleton />}>
        <Review params={params} />
      </Suspense>
    </div>
  );
}

/** A talent review as a manager sees it: only people on their own teams. Checked on every request. */
async function Review({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manager = await requireManager();
  if (!isUuid(id)) notFound();
  const review = await getManagerReview(getDb(), manager.orgId, manager.userId, id);
  if (!review) notFound();
  const open = review.status === "open";
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{review.name}</h1>
        <p className="text-muted-foreground">
          {when(review.reviewOn)} ·{" "}
          {!open
            ? "This review is closed. These are the agreed placements."
            : review.canPropose
              ? "Propose where each of your people sits on performance and potential. Your people team agrees the final placement."
              : "Your people team places everyone in this review. You can see the agreed placements for your people."}
        </p>
        {open && review.reviewOn >= isoDay(new Date()) ? (
          <AddToCalendar href={`/manager/calendar/review/${review.id}`} label="Add review date to calendar" mayChange />
        ) : null}
        <p className="max-w-3xl text-sm text-muted-foreground" data-testid="placement-limits">{PLACEMENT_LIMITS}</p>
        {review.shared ? (
          <p className="text-sm font-medium" data-testid="shared-view-note">
            Shared view for the calibration meeting: you can see everyone in this review. You can only propose for your own people.
          </p>
        ) : null}
      </header>
      <ul className="space-y-4" data-testid="manager-placements">
        {review.placements.map((p) => (
          <li key={p.personId} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-semibold">{p.person}</h2>
              <span className="text-sm text-muted-foreground">{p.team ?? "No team"}</span>
            </div>
            <p className="text-sm">
              Agreed placement: <span className="font-medium">{placementText(p)}</span>
              {p.note ? <> · {p.note}</> : null}
            </p>
            {open && p.own && review.canPropose ? (
              <ProposalForm
                reviewId={review.id}
                personId={p.personId}
                person={p.person}
                values={{ performance: p.proposal?.performance ?? null, potential: p.proposal?.potential ?? null, note: p.proposal?.note ?? "" }}
              />
            ) : !p.own ? null : p.proposal ? (
              <p className="text-sm text-muted-foreground">You proposed: {placementText(p.proposal)}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
