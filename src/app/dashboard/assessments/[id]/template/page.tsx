import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { CleaningNotes, TemplateContents, templateSummary } from "@/components/template-contents";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { assessmentAsTemplate } from "@/lib/data/template-library";
import { isUuid } from "@/lib/ids";
import { SaveTemplateForm } from "./save-template-form";

export const metadata: Metadata = { title: "Save as a template · Talentz" };

export default function SaveTemplatePage({ params }: PageProps<"/dashboard/assessments/[id]/template">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SaveTemplate params={params} />
    </Suspense>
  );
}

async function SaveTemplate({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const made = await assessmentAsTemplate(getDb(), practitioner.orgId, id);
  if (!made) notFound();
  const { template: t, replaced, check } = made;
  const empty = !t.content.competencies.length && !t.content.extraQuestions?.length && !t.content.commentQuestions.length;
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Save as a template</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Keep these questions to use again or to share as a file. Only the questions, targets and suggested actions are
          saved: no people, answers or results.
        </p>
      </header>
      {empty ? (
        <p className="text-sm" data-testid="nothing-to-save">
          This assessment has no saved questions yet. Add some on the Questions page and save the draft first.
        </p>
      ) : (
        <>
          <SaveTemplateForm assessmentId={id} name={t.name} />
          <section aria-labelledby="template-preview-heading" className="space-y-4">
            <div className="space-y-1">
              <h2 id="template-preview-heading" className="text-xl font-semibold">
                What will be saved
              </h2>
              <p className="text-sm">{templateSummary(t)}</p>
              {t.license ? <p className="text-xs text-muted-foreground wrap-anywhere">License: {t.license}</p> : null}
            </div>
            <CleaningNotes replaced={replaced} check={check} />
            <TemplateContents template={t} level={3} />
          </section>
        </>
      )}
    </div>
  );
}
