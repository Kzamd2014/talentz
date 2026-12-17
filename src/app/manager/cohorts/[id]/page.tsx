import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { CohortRollupView } from "@/components/report/cohort-rollup";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getManagerCohortRollup } from "@/lib/data/cohorts";
import { isUuid } from "@/lib/ids";
import { PrintPageButton } from "@/components/print-page-button";

export const metadata: Metadata = { title: "360 cohort · Talentz" };

export default function ManagerCohortPage({ params }: PageProps<"/manager/cohorts/[id]">) {
  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm text-muted-foreground print:hidden">
        <Link href="/manager" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>Your teams
        </Link>
      </p>
      <Suspense fallback={<PageSkeleton />}>
        <Cohort params={params} />
      </Suspense>
    </div>
  );
}

/** A cohort roll-up covering 5 or more people on this manager's teams. Checked on every request. */
async function Cohort({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manager = await requireManager();
  if (!isUuid(id)) notFound();
  const rollup = await getManagerCohortRollup(getDb(), manager.orgId, manager.userId, id);
  if (rollup.state === "not-found") notFound();
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">{rollup.name}</h1>
          {rollup.state === "ready" ? <PrintPageButton label="Save as PDF" /> : null}
        </div>
        <p className="text-muted-foreground">
          A 360 roll-up for a group that includes 5 or more people on your teams. It shows the group as a whole, never any
          one person.
        </p>
      </header>
      <CohortRollupView rollup={rollup} />
    </div>
  );
}
