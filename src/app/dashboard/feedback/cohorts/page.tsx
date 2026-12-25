import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listCohorts } from "@/lib/data/cohorts";
import { listPeople } from "@/lib/data/people";
import { CohortForm } from "./cohort-form";

export const metadata: Metadata = { title: "360 cohorts · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function CohortsPage() {
  return (
    <div className="space-y-8">
      <BackLink href="/dashboard/feedback">360 feedback</BackLink>
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">360 cohorts</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Combine the 360s of a group, such as everyone in a leadership program, to show the program&apos;s impact: average
          scores and gaps per competency, how much people differ, and change where 360s have been run again. A roll-up never
          shows any one person&apos;s scores, and needs 5 or more people with a finished 360.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Cohorts />
      </Suspense>
    </div>
  );
}

async function Cohorts() {
  const practitioner = await requirePractitioner();
  const db = getDb();
  const [cohorts, people] = await Promise.all([listCohorts(db, practitioner.orgId), listPeople(db, practitioner.orgId)]);
  return (
    <>
      {cohorts.length ? (
        <ul className="divide-y rounded-lg border" data-testid="cohort-list">
          {cohorts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3 text-sm">
              <Link href={`/dashboard/feedback/cohorts/${c.id}`} className={`inline-block py-1 font-medium ${linkClass}`}>
                {c.name}
              </Link>
              <span className="text-muted-foreground">{c.members === 1 ? "1 person" : `${c.members} people`}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm" data-testid="no-cohorts">
          No cohorts yet.
        </p>
      )}
      <section aria-labelledby="new-cohort-heading" className="space-y-4">
        <h2 id="new-cohort-heading" className="text-xl font-semibold">
          New cohort
        </h2>
        {people.length ? (
          <CohortForm people={people.map((p) => ({ id: p.id, label: p.teamName ? `${p.name} (${p.teamName})` : p.name }))} />
        ) : (
          <p className="text-sm" data-testid="cohort-needs-people">
            Add people to your{" "}
            <Link href="/dashboard/people" className={linkClass}>
              people list
            </Link>{" "}
            first.
          </p>
        )}
      </section>
    </>
  );
}
