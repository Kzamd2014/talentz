import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listAssessments } from "@/lib/data/assessments";

export const metadata: Metadata = { title: "Dashboard · Talentz" };

const STATUS_LABEL = { draft: "Draft", open: "Collecting responses", closed: "Closed" } as const;

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Assessments</h1>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <AssessmentList />
      </Suspense>
    </div>
  );
}

async function AssessmentList() {
  const practitioner = await requirePractitioner();
  const assessments = await listAssessments(getDb(), practitioner.orgId);

  if (assessments.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No assessments yet</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Creating an assessment from a template or from scratch is coming next.
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className="divide-y rounded-lg border">
      {assessments.map((a) => (
        <li key={a.id} className="flex items-center justify-between px-4 py-3">
          <span className="font-medium">{a.name}</span>
          <span className="text-sm text-muted-foreground">
            {STATUS_LABEL[a.status]}
            {a.round > 1 ? ` · Round ${a.round}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
