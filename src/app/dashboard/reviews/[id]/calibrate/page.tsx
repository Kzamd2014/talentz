import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { placementText } from "@/components/reviews/levels";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getSpreadGuide, listMoves, type SpreadRow, spreadOf } from "@/lib/data/calibration";
import { getReview } from "@/lib/data/talent-reviews";
import { isUuid } from "@/lib/ids";
import { GuideForm, MoveForm, SharedViewToggle } from "./calibrate-forms";
import { CalibrationLog } from "@/components/reviews/calibration-log";

export const metadata: Metadata = { title: "Calibration meeting · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const WORD = { low: "Low", medium: "Medium", high: "High" } as const;

export default function CalibratePage({ params, searchParams }: PageProps<"/dashboard/reviews/[id]/calibrate">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Calibrate params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Calibrate({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const review = await getReview(db, practitioner.orgId, id);
  if (!review) notFound();
  const [moves, guide] = await Promise.all([listMoves(db, practitioner.orgId, id), getSpreadGuide(db, practitioner.orgId)]);
  const teamId = typeof query.team === "string" ? query.team : "";
  const chosen = review.teams.find((t) => t.id === teamId) ?? null;
  const people = chosen ? review.placements.filter((p) => p.team === chosen.name) : review.placements;
  const spread = spreadOf(people, guide);
  const open = review.status === "open";
  const base = `/dashboard/reviews/${review.id}/calibrate`;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <BackLink href={`/dashboard/reviews/${review.id}`}>{review.name}</BackLink>
        <h1 className="text-3xl font-semibold">Calibration meeting: {review.name}</h1>
        <p className="text-muted-foreground">
          Compare proposals with agreed placements and move people together. Every move needs a short reason and is logged.
          Only practitioners and owners see the log.
        </p>
        <p className="text-sm text-muted-foreground">
          The fairness check, which compares high-potential, high-performance and successor shares across groups, is ready once the review
          closes.
        </p>
        {!open ? <p className="text-sm font-medium">This review is closed, so placements can&apos;t change.</p> : null}
      </div>

      {review.teams.length > 1 ? (
        <nav aria-label="Teams" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={base} className={`inline-block py-1 ${linkClass} aria-[current=page]:font-semibold aria-[current=page]:no-underline`} aria-current={chosen ? undefined : "page"}>
            All teams
          </Link>
          {review.teams.map((t) => (
            <Link key={t.id} href={`${base}?team=${t.id}`} className={`inline-block py-1 ${linkClass} aria-[current=page]:font-semibold aria-[current=page]:no-underline`} aria-current={chosen?.id === t.id ? "page" : undefined}>
              {t.name}
            </Link>
          ))}
        </nav>
      ) : null}

      {open ? (
        <section aria-labelledby="shared-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <h2 id="shared-heading" className="font-semibold">
            What managers see
          </h2>
          <SharedViewToggle reviewId={review.id} on={review.sharedView} />
        </section>
      ) : null}

      <section aria-labelledby="people-heading" className="space-y-4">
        <h2 id="people-heading" className="text-xl font-semibold">
          People{chosen ? ` in ${chosen.name}` : ""}
        </h2>
        {people.length ? (
          <ul className="space-y-4" data-testid="calibration-people">
            {people.map((p) => (
              <li key={p.personId} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{p.person}</h3>
                  <span className="text-sm text-muted-foreground">{p.team ?? "No team"}</span>
                </div>
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Manager proposed</dt>
                    <dd data-testid={`calibration-proposal-${p.personId}`}>{p.proposal ? placementText(p.proposal) : "No proposal"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Agreed now</dt>
                    <dd className="font-medium" data-testid={`calibration-agreed-${p.personId}`}>
                      {placementText(p)}
                    </dd>
                  </div>
                </dl>
                {open ? (
                  <MoveForm
                    reviewId={review.id}
                    personId={p.personId}
                    person={p.person}
                    current={{ performance: p.performance, potential: p.potential }}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">No one to show.</p>
        )}
      </section>

      <section aria-labelledby="spread-heading" className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
        <h2 id="spread-heading" className="font-semibold">
          Spread check
        </h2>
        <p className="text-sm text-muted-foreground">
          How the {spread.placed} placed {spread.placed === 1 ? "person falls" : "people fall"} across low, medium and high
          {guide ? ", beside your guide" : ""}. This is information only: nothing forces a spread, and it never stops you closing the review.
        </p>
        <div className="grid gap-6 md:grid-cols-2">
          <SpreadTable caption="Performance" rows={spread.performance} />
          <SpreadTable caption="Potential" rows={spread.potential} />
        </div>
        <GuideForm reviewId={review.id} guide={guide} />
      </section>

      <section aria-labelledby="log-heading" className="space-y-3">
        <h2 id="log-heading" className="text-xl font-semibold">
          Calibration log
        </h2>
        <CalibrationLog moves={moves} />
      </section>
    </div>
  );
}

function SpreadTable({ caption, rows }: { caption: string; rows: SpreadRow[] }) {
  const hasGuide = rows.some((r) => r.guide !== null);
  return (
    <table className="w-full text-sm" data-testid={`spread-${caption.toLowerCase()}`}>
      <caption className="mb-2 text-left font-medium">{caption}</caption>
      <thead>
        <tr className="border-b text-left">
          <th scope="col" className="py-1 font-medium">Level</th>
          <th scope="col" className="py-1 text-right font-medium">People</th>
          <th scope="col" className="py-1 text-right font-medium">Share</th>
          {hasGuide ? <th scope="col" className="py-1 text-right font-medium">Guide</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.level} className="border-b last:border-0">
            <th scope="row" className="py-1 text-left font-normal">{WORD[r.level]}</th>
            <td className="py-1 text-right tabular-nums">{r.count}</td>
            <td className="py-1 text-right tabular-nums">{r.percent}%</td>
            {hasGuide ? <td className="py-1 text-right tabular-nums">{r.guide}%</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
