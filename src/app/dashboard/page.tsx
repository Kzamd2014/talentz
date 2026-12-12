import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listAssessments } from "@/lib/data/assessments";
import { listChanges } from "@/lib/data/changes";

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
      <section aria-labelledby="changes-heading" className="space-y-4 pt-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id="changes-heading" className="text-2xl font-semibold">
            Changes
          </h2>
          <Button asChild variant="outline">
            <Link href="/dashboard/changes/new">New change</Link>
          </Button>
        </div>
        <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
          <ChangeList />
        </Suspense>
      </section>
    </div>
  );
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

async function ChangeList() {
  const practitioner = await requirePractitioner();
  const changes = await listChanges(getDb(), practitioner.orgId);
  if (changes.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Running a change, such as a new system or a restructure? Group its assessments under a change to see readiness on
        one timeline.
      </p>
    );
  }
  return (
    <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="change-list">
      {changes.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <Link href={`/dashboard/changes/${c.id}`} className="font-medium underline-offset-4 hover:underline">
            {c.name}
          </Link>
          <span className="text-sm text-muted-foreground">
            {c.assessments} {c.assessments === 1 ? "assessment" : "assessments"} · Starts {day(c.startDate)}
            {c.goLiveDate ? ` · Goes live ${day(c.goLiveDate)}` : ""}
          </span>
        </li>
      ))}
    </ul>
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
