import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getSurveyLanguages } from "@/lib/data/survey-languages";
import { LANGUAGES } from "@/lib/i18n/languages";
import { isUuid } from "@/lib/ids";
import { MainLanguageForm } from "./language-forms";

export const metadata: Metadata = { title: "Languages · Talentz" };

export default function LanguagesPage({ params }: PageProps<"/dashboard/assessments/[id]/languages">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SurveyLanguagesPage params={params} />
    </Suspense>
  );
}

async function SurveyLanguagesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const survey = await getSurveyLanguages(getDb(), practitioner.orgId, id);
  if (!survey) notFound();
  const main = LANGUAGES[survey.language];

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Languages</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Choose the language you write the questions in. People then see everything around them in that language too:
          the answer choices, buttons, privacy notice, invitation and reminders.
        </p>
      </header>

      <section aria-labelledby="main-language-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
        <h2 id="main-language-heading" className="text-xl font-semibold">
          Language of the questions
        </h2>
        {survey.status === "draft" ? (
          <MainLanguageForm assessmentId={survey.id} language={survey.language} />
        ) : (
          <p className="text-sm" data-testid="main-language">
            {main.english}. This can&apos;t change now that the survey has opened.
          </p>
        )}
        {main.reviewed ? null : (
          <p className="max-w-2xl text-sm" data-testid="unreviewed-note">
            <strong>Not checked by a person yet.</strong> Talentz&apos;s own words in {main.english} were translated by a
            computer. People answering the survey are told so. Ask someone fluent to read the{" "}
            <Link href={`/dashboard/assessments/${survey.id}/preview`} className="underline underline-offset-4">
              preview
            </Link>{" "}
            before you send it.
          </p>
        )}
      </section>
    </div>
  );
}
