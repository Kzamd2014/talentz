import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { CleaningNotes, TemplateContents, templateSummary } from "@/components/template-contents";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getShareable } from "@/lib/data/template-library";
import { isUuid } from "@/lib/ids";
import { ConfirmButton } from "../../plans/plan-forms";
import { deleteTemplateAction } from "../actions";

export const metadata: Metadata = { title: "Template · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function TemplatePage({ params, searchParams }: PageProps<"/dashboard/templates/[tid]">) {
  return (
    <div className="space-y-6">
      <Link href="/dashboard/templates" className={`text-sm ${linkClass}`}>
        Back to templates
      </Link>
      <Suspense fallback={<PageSkeleton />}>
        <Template params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** The template exactly as its file would hold it. */
async function Template({
  params,
  searchParams,
}: {
  params: Promise<{ tid: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const practitioner = await requirePractitioner();
  const [{ tid }, { done }] = await Promise.all([params, searchParams]);
  if (!isUuid(tid)) notFound();
  const [t] = await getShareable(getDb(), practitioner.orgId, [tid]);
  if (!t) notFound();
  const use = t.content.audience === "360" ? `/dashboard/feedback/new?template=${t.id}` : `/dashboard/assessments/new?template=${t.id}`;
  return (
    <div className="space-y-6">
      {done === "saved" ? (
        <>
          <p id="template-done" tabIndex={-1} className="text-sm font-medium outline-none" data-testid="template-done">
            Saved to your templates.
          </p>
          <FocusOnMount id="template-done" />
        </>
      ) : null}
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold wrap-anywhere">{t.name}</h1>
        <p className="text-sm">{templateSummary(t)}</p>
        {t.description ? <p className="max-w-2xl text-sm text-muted-foreground wrap-anywhere">{t.description}</p> : null}
        <p className="max-w-2xl text-xs text-muted-foreground wrap-anywhere">
          {t.license ? `License: ${t.license}` : "No license given. Share it only if you wrote the questions or have permission to share them."}
        </p>
      </header>
      <div className="flex flex-wrap items-start gap-3">
        <Button asChild>
          <Link href={use}>{t.content.audience === "360" ? "Start a 360 with it" : "Start an assessment with it"}</Link>
        </Button>
        <Button asChild variant="outline">
          <a href={`/dashboard/templates/download?id=${t.id}`}>Download as a file</a>
        </Button>
        {t.own ? (
          <ConfirmButton
            id="delete-template"
            question="Delete this template? Assessments made from it keep their questions, but new action plans for them lose its suggested actions."
            label="Delete"
            confirmLabel="Yes, delete it"
            pendingLabel="Deleting…"
            run={deleteTemplateAction.bind(null, t.id)}
          />
        ) : null}
      </div>
      <p className="max-w-2xl text-sm text-muted-foreground">
        The file holds exactly what you see on this page.
        {t.own ? " To change the questions, start an assessment with this template, edit it and save it as a new template." : ""}
        {t.content.audience === "360" ? " {name} becomes the person's first name when raters see it." : ""}
      </p>
      <CleaningNotes replaced={t.replaced} check={t.check} />
      <TemplateContents template={t} />
    </div>
  );
}
