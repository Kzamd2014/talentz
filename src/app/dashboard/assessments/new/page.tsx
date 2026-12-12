import type { Metadata } from "next";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listTemplates } from "@/lib/data/builder";
import { NewAssessmentForm } from "./new-assessment-form";

export const metadata: Metadata = { title: "New assessment · Talentz" };

export default function NewAssessmentPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">New assessment</h1>
        <p className="text-sm text-muted-foreground">
          Start from a template and adjust it, or build your own. You can change everything before you send it.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading templates…</p>}>
        <TemplateChooser />
      </Suspense>
    </div>
  );
}

async function TemplateChooser() {
  const practitioner = await requirePractitioner();
  const templates = await listTemplates(getDb(), practitioner.orgId);
  return <NewAssessmentForm templates={templates} />;
}
