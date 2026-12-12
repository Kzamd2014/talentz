import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessmentForBuilder } from "@/lib/data/builder";
import { Builder } from "./builder";

export const metadata: Metadata = { title: "Edit assessment · Talentz" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AssessmentPage({ params }: PageProps<"/dashboard/assessments/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/dashboard" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        ← All assessments
      </Link>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <AssessmentEditor params={params} />
      </Suspense>
    </div>
  );
}

async function AssessmentEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!UUID.test(id)) notFound();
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
