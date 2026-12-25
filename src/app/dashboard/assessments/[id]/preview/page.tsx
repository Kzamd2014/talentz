import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Eye } from "lucide-react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessment } from "@/lib/data/assessments";
import { get360, personalizeSections } from "@/lib/data/feedback";
import { firstName } from "@/lib/feedback/groups";
import { getPrivacySettings } from "@/lib/data/privacy";
import { offeredVersions } from "@/lib/data/translations";
import { getSurveySections } from "@/lib/data/survey";
import { isUuid } from "@/lib/ids";
import { toLanguage } from "@/lib/i18n/languages";
import { wordsFor } from "@/lib/i18n/respondent";
import { SurveyView } from "@/app/s/[token]/survey-view";

export const metadata: Metadata = { title: "Preview survey · Talentz" };

export default function PreviewPage({ params }: PageProps<"/dashboard/assessments/[id]/preview">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Preview params={params} />
    </Suspense>
  );
}

/** The survey exactly as respondents see it, with nothing saved or sent. */
async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  // Checks the assessment belongs to this organization before reading its questions.
  const a = await getAssessment(db, practitioner.orgId, id);
  if (!a) notFound();
  const [rawSections, privacy, feedback] = await Promise.all([
    getSurveySections(db, a.id),
    getPrivacySettings(db, practitioner.orgId),
    get360(db, practitioner.orgId, a.id),
  ]);
  // A 360 previews as its raters see it, with the person's first name in each
  // statement (their code in pseudonymous mode, as everywhere in the dashboard).
  const name = feedback ? firstName(feedback.person.label) : undefined;
  const language = toLanguage(a.language);
  // Complete translations show before they are reviewed, so a fluent reader can check them in place.
  const offered = await offeredVersions(db, a.id, rawSections, { drafts: true });
  const versions = offered.map((v) => ({ ...v, sections: name ? personalizeSections(v.sections, name) : v.sections, words: wordsFor(v.language, { ongoing: a.ongoing, repeats: a.repeatPeople === true }) }));

  return (
    <div className="space-y-8">
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-l-4 border-l-brass bg-card px-5 py-4 shadow-sm"
        data-testid="preview-banner"
      >
        <p className="flex items-center gap-2.5 text-sm">
          <Eye aria-hidden="true" className="size-5 shrink-0 text-brass-foreground" />
          <span>
            <strong>Preview.</strong> This is what people see from their link. Try it out: nothing you enter is saved or
            sent.
          </span>
        </p>
        <Link href={`/dashboard/assessments/${a.id}`} className="text-sm font-medium underline underline-offset-4">
          Back to the assessment
        </Link>
      </div>
      <div className="mx-auto w-full max-w-3xl rounded-2xl border bg-background px-4 py-8 sm:px-8">
        <SurveyView
          token=""
          versions={versions}
          startIn={language}
          orgName={practitioner.orgName}
          privacy={privacy}
          feedbackFor={name}
          initial={{}}
          preview
        />
      </div>
    </div>
  );
}
