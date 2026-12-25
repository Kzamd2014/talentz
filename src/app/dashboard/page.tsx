import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { DirectoryNotice } from "@/components/directory/directory-notice";
import { ActionsNotice } from "./actions/actions-notice";
import { TrainingNotice } from "./training/training-notice";
import { AssessmentList, ChangeList, NewAssessmentButton } from "./lists";

export const metadata: Metadata = { title: "Dashboard · Talentz" };

/** How many of each list Home shows, so change projects stay in view below the assessments. */
const NEWEST = 6;

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">Home</h1>
        <p className="text-muted-foreground">
          Your assessments and change projects, in one place. Looking for something in your results?{" "}
          <Link
            href="/dashboard/ask"
            className="font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Ask in your own words
          </Link>
          .
        </p>
      </div>
      <Suspense fallback={null}>
        <DirectoryNotice />
      </Suspense>
      <Suspense fallback={null}>
        <ActionsNotice />
      </Suspense>
      <Suspense fallback={null}>
        <TrainingNotice />
      </Suspense>
      <section aria-labelledby="assessments-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="assessments-heading" className="text-2xl font-semibold">
            Assessments
          </h2>
          <NewAssessmentButton />
        </div>
        <Suspense fallback={<PageSkeleton />}>
          <AssessmentList limit={NEWEST} />
        </Suspense>
      </section>
      <section aria-labelledby="changes-heading" className="space-y-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="changes-heading" className="text-2xl font-semibold">
            Change projects
          </h2>
          <Button asChild variant="outline">
            <Link href="/dashboard/changes/new">New change project</Link>
          </Button>
        </div>
        <Suspense fallback={<PageSkeleton />}>
          <ChangeList limit={NEWEST} />
        </Suspense>
      </section>
    </div>
  );
}

