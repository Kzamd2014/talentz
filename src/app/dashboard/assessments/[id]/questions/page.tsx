import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessmentForBuilder } from "@/lib/data/builder";
import { getSurveyLanguages } from "@/lib/data/translations";
import { LANGUAGES } from "@/lib/i18n/languages";
import { isUuid } from "@/lib/ids";
import Link from "next/link";
import { Eye, Files, Languages } from "lucide-react";
import { Builder } from "./builder";
import { QuestionList } from "./question-list";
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
  const languages = await getSurveyLanguages(getDb(), practitioner.orgId, id);
  const more = languages?.translations.length ?? 0;
  const languageLabel = languages
    ? more
      ? `Languages: ${LANGUAGES[languages.language].english} and ${more} more`
      : `Language: ${LANGUAGES[languages.language].english}`
    : null;

  return (
    <div className="space-y-4">
      <p className="flex flex-wrap justify-end gap-x-6 gap-y-2">
        {languageLabel ? (
          <Link
            href={`/dashboard/assessments/${assessment.id}/languages`}
            className="inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-4"
          >
            <Languages aria-hidden="true" className="size-4" />
            {languageLabel}
          </Link>
        ) : null}
        <Link
          href={`/dashboard/assessments/${assessment.id}/template`}
          className="inline-flex items-center gap-1.5 py-1 text-sm font-medium underline underline-offset-4"
        >
          <Files aria-hidden="true" className="size-4" />
          Save as a template
        </Link>
        <Link
          href={`/dashboard/assessments/${assessment.id}/preview`}
          className="inline-flex items-center gap-1.5 py-1 text-sm font-medium underline underline-offset-4"
        >
          <Eye aria-hidden="true" className="size-4" />
          Preview the survey as people will see it
        </Link>
      </p>
      {assessment.status !== "draft" ? (
        <QuestionList draft={assessment.draft} sectionLabel="Competencies and themes" />
      ) : (
        <Builder
          assessmentId={assessment.id}
          initialDraft={assessment.draft}
          templateName={assessment.templateName}
          readOnly={false}
          is360={assessment.kind === "feedback_360"}
        />
      )}
    </div>
  );
}
