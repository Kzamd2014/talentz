import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScrollTable } from "@/components/scroll-table";
import { PageSkeleton } from "@/components/page-skeleton";
import { buttonVariants } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listReviews } from "@/lib/data/talent-reviews";

export const metadata: Metadata = { title: "Talent reviews · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const when = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

export default function ReviewsPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Talent reviews</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Place each person on performance and potential, low, medium or high, with an optional note. Managers of the
          teams in a review can propose placements for their own people; you agree the final placement. Closing a review
          keeps it as a record, and the next one can start from it to show movement.
        </p>
        <Link href="/dashboard/reviews/new" className={buttonVariants()} data-testid="new-review">
          Open a talent review
        </Link>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const practitioner = await requirePractitioner();
  const rows = await listReviews(getDb(), practitioner.orgId);
  if (!rows.length) {
    return (
      <p className="text-sm" data-testid="no-reviews">
        No talent reviews yet. A review covers the people on one or more teams, so set up your teams on{" "}
        <Link href="/dashboard/people" className={linkClass}>
          People and teams
        </Link>{" "}
        first.
      </p>
    );
  }
  return (
    <ScrollTable label="Table of talent reviews" className="rounded-lg border">
      <table className="w-full text-sm" data-testid="reviews-table">
        <caption className="sr-only">Talent reviews, newest first</caption>
        <thead className="bg-muted/50 text-left">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">Review</th>
            <th scope="col" className="px-4 py-2 font-medium">Date</th>
            <th scope="col" className="px-4 py-2 font-medium">Status</th>
            <th scope="col" className="px-4 py-2 font-medium">People</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-2">
                <Link href={`/dashboard/reviews/${r.id}`} className={linkClass}>
                  {r.name}
                </Link>
              </td>
              <td className="px-4 py-2">{when(r.reviewOn)}</td>
              <td className="px-4 py-2">{r.status === "open" ? "Open" : "Closed"}</td>
              <td className="px-4 py-2">{r.people}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
