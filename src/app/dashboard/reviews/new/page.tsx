import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listTeams } from "@/lib/data/people";
import { listClosedReviews } from "@/lib/data/talent-reviews";
import { NewReviewForm } from "./new-review-form";

export const metadata: Metadata = { title: "Open a talent review · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function NewReviewPage() {
  return (
    <div className="space-y-8">
      <BackLink href="/dashboard/reviews">Talent reviews</BackLink>
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Open a talent review</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Everyone now on the teams you choose is added. You can add people who join later.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Form />
      </Suspense>
    </div>
  );
}

async function Form() {
  const practitioner = await requirePractitioner();
  const db = getDb();
  const [teams, closed] = await Promise.all([listTeams(db, practitioner.orgId), listClosedReviews(db, practitioner.orgId)]);
  if (!teams.length) {
    return (
      <p className="text-sm" data-testid="no-teams-for-review">
        Add teams on the{" "}
        <Link href="/dashboard/people" className={linkClass}>
          people list
        </Link>{" "}
        first.
      </p>
    );
  }
  return (
    <NewReviewForm
      teams={teams.map((t) => ({ id: t.id, label: `${t.name} (${t.people === 1 ? "1 person" : `${t.people} people`})` }))}
      closed={closed.map((r) => ({ id: r.id, name: r.name }))}
      today={new Date().toISOString().slice(0, 10)}
    />
  );
}
