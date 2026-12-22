import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import {
  type FairnessGrouping,
  type Measure,
  getFairnessCheck,
  logFairnessView,
} from "@/lib/data/fairness-check";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "Fairness check · Talentz" };

const printedOn = () => new Date().toLocaleDateString("en", { dateStyle: "long" });

const linkClass =
  "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const MEASURES: { key: Measure; label: string }[] = [
  { key: "highPotential", label: "High potential" },
  { key: "highPerformance", label: "High performance" },
  { key: "successors", label: "Named successors" },
];

export default function FairnessPage({
  params,
}: PageProps<"/dashboard/reviews/[id]/fairness">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Fairness params={params} />
    </Suspense>
  );
}

async function Fairness({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const check = await getFairnessCheck(db, practitioner.orgId, id);
  if (!check) notFound();
  if (check.closed) await logFairnessView(db, practitioner, check.reviewName);
  const hidden = MEASURES.filter((m) => check.hidden.includes(m.key)).map((m) =>
    m.label.toLowerCase(),
  );

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link
          href={`/dashboard/reviews/${check.reviewId}`}
          className={`text-sm print:hidden ${linkClass}`}
        >
          Back to {check.reviewName}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">
            Fairness check: {check.reviewName}
          </h1>
          {check.overall ? <PrintPageButton label="Print or save as PDF" /> : null}
        </div>
        <p className="hidden text-sm print:block" data-testid="print-note">
          Fairness summary printed from Talentz on {printedOn()}. For the meeting only: it has no share link. Groups of fewer than 5 are
          combined and nobody is named.
        </p>
        <p className="max-w-prose text-muted-foreground">
          For each way of grouping people, this compares three shares with
          everyone else in the review: people in high-potential boxes, people in
          high-performance boxes, and people named as a successor for a key
          role. It&apos;s here to help you ask questions. It doesn&apos;t change
          or block any placement.
        </p>
        <p className="max-w-prose text-sm text-muted-foreground">
          Groups of fewer than 5 placed people are combined into Other, and a
          grouping shows only when at least two groups can be compared. Only
          practitioners and owners can see this page. Opening it is noted in the
          activity record by review name only.
        </p>
      </div>

      {!check.closed ? (
        <p
          data-testid="fairness-open"
          className="rounded-xl border bg-card p-5"
        >
          The fairness check is ready when this review closes. While placements
          can still change, comparing the figures before and after one move
          could show which groups that person is in.
        </p>
      ) : check.overall ? (
        <>
          <p data-testid="fairness-overall">
            Across all {check.placed} placed people:{" "}
            {MEASURES.filter((m) => check.overall?.[m.key] !== null)
              .map((m) => `${check.overall?.[m.key]}% ${m.label.toLowerCase()}`)
              .join(", ")}
            .
          </p>
          {hidden.length ? (
            <p
              data-testid="fairness-hidden"
              className="text-sm text-muted-foreground"
            >
              Not broken down: {hidden.join(", ")}. Fewer than 5 people are in
              it, or fewer than 5 are outside it, so the groups would show where
              those few people are.
            </p>
          ) : null}
        </>
      ) : (
        <p
          data-testid="fairness-empty"
          className="rounded-xl border bg-card p-5"
        >
          Nothing can be compared for this review. Each group needs at least 5
          placed people, there must be at least two groups, and each measure
          needs at least 5 people in it and 5 outside it.
        </p>
      )}

      {check.groupings.map((g, i) => (
        <Grouping
          key={`${g.kind}-${g.name}`}
          grouping={g}
          headingId={`fairness-grouping-${i}`}
        />
      ))}
    </div>
  );
}

function Grouping({
  grouping: g,
  headingId,
}: {
  grouping: FairnessGrouping;
  headingId: string;
}) {
  const title = `By ${g.kind === "field" ? g.name : g.name.toLowerCase()}`;
  const measures = MEASURES.filter((m) =>
    g.rows?.some((r) => r.shares[m.key] !== null),
  );
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3"
      data-testid="fairness-grouping"
    >
      <h2 id={headingId} className="text-xl font-semibold">
        {title}
      </h2>
      {g.rows ? (
        <div
          role="region"
          tabIndex={0}
          aria-label={`${title}: table`}
          className="overflow-x-auto rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <table className="w-full text-sm">
            <caption className="sr-only">
              Share of placed people in each measure for each group, with
              everyone else&apos;s share below each figure.
            </caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Group
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Placed people
                </th>
                {measures.map((m) => (
                  <th
                    key={m.key}
                    scope="col"
                    className="px-4 py-2 text-right font-medium"
                  >
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {g.rows.map((r) => (
                <tr key={r.group}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {r.other ? "Other (smaller groups combined)" : r.group}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {r.people}
                  </td>
                  {measures.map((m) => (
                    <td
                      key={m.key}
                      className="px-4 py-2 text-right tabular-nums"
                    >
                      {r.shares[m.key]}%
                      <span className="sr-only">, compared with </span>
                      <span className="block text-xs text-muted-foreground">
                        {r.other
                          ? "everyone in the named groups"
                          : "everyone else"}{" "}
                        {r.rest[m.key]}%
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {g.reason === "none-recorded"
            ? `No ${g.kind === "field" ? `${g.name} values` : `${g.name.toLowerCase()}s`} are recorded for the people in this review yet.`
            : "The groups are too small to compare without pointing to a few people."}
        </p>
      )}
    </section>
  );
}
