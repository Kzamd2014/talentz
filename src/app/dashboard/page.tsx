import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listAssessments } from "@/lib/data/assessments";
import { listChanges } from "@/lib/data/changes";
import { PageSkeleton } from "@/components/page-skeleton";
import { sampleAssessmentName, sampleReadinessRounds } from "@/db/sample-data";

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
      <Suspense fallback={<PageSkeleton />}>
        <AssessmentList />
      </Suspense>
      <section aria-labelledby="changes-heading" className="space-y-4 pt-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id="changes-heading" className="text-2xl font-semibold">
            Change projects
          </h2>
          <Button asChild variant="outline">
            <Link href="/dashboard/changes/new">New change project</Link>
          </Button>
        </div>
        <Suspense fallback={<PageSkeleton />}>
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
        Running a change, such as a new system or a restructure? Group its assessments under a change project to see readiness
        on one timeline.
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
      <Card data-testid="first-steps">
        <CardHeader>
          <CardTitle>Your first assessment, in four steps</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
            <li>Pick a template (team pulse, leadership or change readiness) or start blank.</li>
            <li>Check the questions and set a target for each theme, then preview the survey.</li>
            <li>Add the people you want to ask and send each one a private link.</li>
            <li>Once 5 people answer, read the results and agree an action plan.</li>
          </ol>
          <Button asChild>
            <Link href="/dashboard/assessments/new">Start your first assessment</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const pulse = assessments.find((a) => a.name === sampleAssessmentName);
  const readinessRound = assessments.find((a) => a.name === sampleReadinessRounds.at(-1)?.name);

  return (
    <>
      {pulse ? <StartHere pulseId={pulse.id} readinessId={readinessRound?.id} /> : null}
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
    </>
  );
}

/** Shown while the sample assessments are here: where to look first. */
function StartHere({ pulseId, readinessId }: { pulseId: string; readinessId?: string }) {
  const steps = [
    {
      href: `/dashboard/assessments/${pulseId}/results`,
      label: "See a finished report",
      text: "Team pulse (sample) already has answers: scores, gaps, comment themes and an action plan.",
    },
    ...(readinessId
      ? [
          {
            href: `/dashboard/assessments/${readinessId}/readiness`,
            label: "See readiness move during a change",
            text: "A baseline and a mid-point round for a new scheduling system.",
          },
        ]
      : []),
    {
      href: "/dashboard/assessments/new",
      label: "Make your own assessment",
      text: "Start from a template, add people and send private links.",
    },
  ];
  return (
    <section
      aria-labelledby="start-here-heading"
      className="mb-6 space-y-4 rounded-xl border border-l-4 border-l-brass bg-card p-5 shadow-sm"
      data-testid="start-here"
    >
      <div className="space-y-1">
        <h2 id="start-here-heading" className="text-xl font-semibold">
          Start here
        </h2>
        <p className="text-sm text-muted-foreground">
          The assessments marked (sample) come with made-up answers, so you can see what Talentz gives you.
        </p>
      </div>
      <ol className="grid gap-3 sm:grid-cols-3">
        {steps.map((step, i) => (
          <li key={step.href}>
            <Link
              href={step.href}
              className="block h-full space-y-1 rounded-lg border bg-background p-4 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="block font-semibold">
                <span className="text-brass-foreground">{i + 1}.</span> {step.label} <span aria-hidden="true">→</span>
              </span>
              <span className="block text-sm text-muted-foreground">{step.text}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
