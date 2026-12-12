import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessmentForBuilder } from "@/lib/data/builder";
import { isUuid } from "@/lib/ids";
import { Builder } from "./builder";
import { PageSkeleton } from "@/components/page-skeleton";

export const metadata: Metadata = { title: "Questions · Talentz" };

export default function QuestionsPage({ params }: PageProps<"/dashboard/assessments/[id]/questions">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AssessmentEditor params={params} />
    </Suspense>
  );
}

async function AssessmentEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const assessment = await getAssessmentForBuilder(getDb(), practitioner.orgId, id);
  if (!assessment) notFound();

  return (
    <Builder
      assessmentId={assessment.id}
      initialDraft={assessment.draft}
      templateName={assessment.templateName}
      readOnly={assessment.status !== "draft"}
    />
  );
}
