import type { Metadata } from "next";
import { RESEARCH_URL, TEMPLATE_LIMITS } from "@/lib/report/limits";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listTemplates } from "@/lib/data/builder";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { NewAssessmentForm } from "./new-assessment-form";
import { BackToDashboard } from "@/components/back-link";

export const metadata: Metadata = { title: "New assessment · Talentz" };

export default function NewAssessmentPage({ searchParams }: PageProps<"/dashboard/assessments/new">) {
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <BackToDashboard />
        <h1 className="text-3xl font-semibold">New assessment</h1>
        <p className="text-sm text-muted-foreground">
          Start from a template and adjust it, or build your own. You can change everything before you send it.
        </p>
        <p className="text-sm text-muted-foreground" data-testid="template-limits">
          {TEMPLATE_LIMITS}{" "}
          <a
            href={RESEARCH_URL}
            className="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            What the research says
          </a>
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
  const { change: changeParam } = await searchParams;
  const changeId = typeof changeParam === "string" && isUuid(changeParam) ? changeParam : null;
  const [templates, change] = await Promise.all([
    listTemplates(getDb(), practitioner.orgId),
    changeId ? getChange(getDb(), practitioner.orgId, changeId) : null,
  ]);
  return <NewAssessmentForm templates={templates.filter((t) => t.audience !== "360")} change={change ? { id: change.id, name: change.name } : null} />;
}
