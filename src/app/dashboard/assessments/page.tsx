import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { AssessmentList, NewAssessmentButton } from "../lists";

export const metadata: Metadata = { title: "Assessments · Talentz" };

export default function AssessmentsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 id="assessments-heading" tabIndex={-1} className="text-3xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Assessments</h1>
        <NewAssessmentButton />
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <AssessmentList />
      </Suspense>
    </div>
  );
}
