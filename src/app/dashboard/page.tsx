import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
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
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold">Assessments</h1>
        <Button asChild>
          <Link href="/dashboard/assessments/new">New assessment</Link>
        </Button>
      </div>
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
          Create your first assessment from a template, or build your own.
        </CardContent>
      </Card>
    );
  }

  return (
    <ul className="divide-y rounded-xl border bg-card shadow-sm">
      {assessments.map((a) => (
        <li key={a.id} className="flex items-center justify-between px-4 py-3">
          <Link href={`/dashboard/assessments/${a.id}`} className="font-medium underline-offset-4 hover:underline">
            {a.name}
          </Link>
          <span className="text-sm text-muted-foreground">
            {a.responses} {a.responses === 1 ? "response" : "responses"} · {STATUS_LABEL[a.status]}
            {a.round > 1 ? ` · Round ${a.round}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
