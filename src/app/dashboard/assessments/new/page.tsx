import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { QUESTIONS_URL, TEMPLATE_LIMITS } from "@/lib/report/limits";
import Link from "next/link";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listTemplates } from "@/lib/data/builder";
import { getChange } from "@/lib/data/changes";
import { orderTemplates } from "@/lib/builder/template-order";
import { isUuid } from "@/lib/ids";
import { NewAssessmentForm } from "./new-assessment-form";

export const metadata: Metadata = { title: "New assessment · Talentz" };

export default function NewAssessmentPage({ searchParams }: PageProps<"/dashboard/assessments/new">) {
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <BackLink href="/dashboard/assessments">Assessments</BackLink>
        <h1 className="text-3xl font-semibold">New assessment</h1>
        <p className="text-sm text-muted-foreground">
          Start from a template and adjust it, or build your own. You can change everything before you send it.
        </p>
        <p className="text-sm text-muted-foreground" data-testid="template-limits">
          {TEMPLATE_LIMITS}{" "}
          <a
            href={QUESTIONS_URL}
            className="underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Where the questions come from
          </a>
        </p>
        <p className="text-sm text-muted-foreground">
          Got a template file from someone else?{" "}
          <Link
            href="/dashboard/templates/import"
            className="underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Add it to your templates
          </Link>
          .
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading templates…</p>}>
        <TemplateChooser searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function TemplateChooser({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const practitioner = await requirePractitioner();
  const { change: changeParam, template: templateParam } = await searchParams;
  const changeId = typeof changeParam === "string" && isUuid(changeParam) ? changeParam : null;
  const [templates, change] = await Promise.all([
    listTemplates(getDb(), practitioner.orgId),
    changeId ? getChange(getDb(), practitioner.orgId, changeId) : null,
  ]);
  return (
    <NewAssessmentForm
      templates={orderTemplates(templates.filter((t) => t.audience !== "360"), Boolean(change))}
      initial={typeof templateParam === "string" ? templateParam : undefined}
      change={change ? { id: change.id, name: change.name } : null}
    />
  );
}
