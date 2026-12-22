import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { CohortRollupView } from "@/components/report/cohort-rollup";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getCohort, getCohortRollup } from "@/lib/data/cohorts";
import { listPeople } from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import { PrintPageButton } from "@/components/print-page-button";
import { CohortForm, DeleteCohort } from "../cohort-form";

export const metadata: Metadata = { title: "360 cohort · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function CohortPage({ params }: PageProps<"/dashboard/feedback/cohorts/[cohortId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Cohort params={params} />
    </Suspense>
  );
}

async function Cohort({ params }: { params: Promise<{ cohortId: string }> }) {
  const { cohortId } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(cohortId)) notFound();
  const db = getDb();
  const [c, rollup, people] = await Promise.all([
    getCohort(db, practitioner.orgId, cohortId),
    getCohortRollup(db, practitioner.orgId, cohortId),
    listPeople(db, practitioner.orgId),
  ]);
  if (!c || rollup.state === "not-found") notFound();
  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <Link href="/dashboard/feedback/cohorts" className={`text-sm ${linkClass} print:hidden`}>
          Back to 360 cohorts
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">{c.name}</h1>
          {rollup.state === "ready" ? <PrintPageButton label="Save as PDF" /> : null}
        </div>
        <p className="text-muted-foreground">360 roll-up for {c.members.length === 1 ? "1 person" : `${c.members.length} people`}.</p>
        <p className="text-sm print:hidden">
          <Link href={`/dashboard/feedback/fairness?cohort=${c.id}`} className={`font-medium ${linkClass}`}>
            Fairness check for this cohort
          </Link>
        </p>
      </div>
      <CohortRollupView rollup={rollup} />
      <section aria-labelledby="edit-cohort-heading" className="space-y-4 print:hidden">
        <h2 id="edit-cohort-heading" className="text-xl font-semibold">
          Edit the cohort
        </h2>
        <CohortForm
          people={people.map((p) => ({ id: p.id, label: p.teamName ? `${p.name} (${p.teamName})` : p.name }))}
          cohort={{ id: c.id, name: c.name, members: c.members.map((m) => m.id) }}
        />
        <DeleteCohort cohortId={c.id} name={c.name} />
      </section>
    </div>
  );
}
