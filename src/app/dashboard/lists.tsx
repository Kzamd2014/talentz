import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { isAcceptingAnswers, listAssessments } from "@/lib/data/assessments";
import { listChanges } from "@/lib/data/changes";
import { inviteTotals } from "@/lib/data/invites";
import { nextStep } from "@/lib/guide/next-step";
import { ANONYMITY_FLOOR, passesFloor } from "@/lib/privacy/floor";
import { isDemo } from "@/lib/demo";
import { AddSampleButton, RemoveSampleButton } from "./sample-buttons";
import { longDay } from "@/lib/survey/schedule";
import { sampleAssessmentName, sampleReadinessRounds } from "@/db/sample-data";

const STATUS_LABEL = { draft: "Draft", open: "Collecting responses", closed: "Closed" } as const;

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** Under a list that shows only the newest: how many there are in all, and where. */
function SeeAll({ href, total, limit, what }: { href: string; total: number; limit?: number; what: string }) {
  if (!limit || total <= limit) return null;
  return (
    <p className="mt-2 text-sm">
      <Link
        href={href}
        className="inline-block py-1 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        See all {total} {what}
      </Link>
    </p>
  );
}

/** `limit` shows only the newest that many, with a link to the full list. */
export async function ChangeList({ limit }: { limit?: number }) {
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
    <>
      <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="change-list">
        {changes.slice(0, limit).map((c) => (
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
      <SeeAll href="/dashboard/changes" total={changes.length} limit={limit} what="change projects" />
    </>
  );
}

/** `limit` shows only the newest that many, with a link to the full list. */
export async function AssessmentList({ limit }: { limit?: number }) {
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
            <li>Pick a template, such as the five-minute engagement pulse, or start blank.</li>
            <li>Check the questions and set a target for each theme, then preview the survey.</li>
            <li>Add the people you want to ask and send each one a private link.</li>
            <li>Once 5 people answer, read the results and agree an action plan.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/dashboard/assessments/new">Start your first assessment</Link>
            </Button>
            <AddSampleButton />
          </div>
          <p id="sample-note" className="text-muted-foreground">
            The example is a sample survey with made-up answers. It joins your list, marked (sample), until you remove it.
          </p>
        </CardContent>
      </Card>
    );
  }

  const pulse = assessments.find((a) => a.name === sampleAssessmentName);
  const readinessRound = assessments.find((a) => a.name === sampleReadinessRounds.at(-1)?.name);
  const shown = assessments.slice(0, limit);
  // On Home, each survey still under way says what to do next. An ongoing one has no single next step.
  const underWay = limit ? shown.filter((a) => a.status !== "closed" && !a.ongoing && (a.status === "draft" || isAcceptingAnswers(a))) : [];
  const totals = await inviteTotals(getDb(), practitioner.orgId, underWay.map((a) => a.id));
  const next = new Map(
    underWay.map((a) => [
      a.id,
      nextStep({
        status: a.status,
        ...(totals.get(a.id) ?? { invited: 0, sent: 0 }),
        responses: a.responses,
        floor: ANONYMITY_FLOOR,
        readiness: false,
        opensOn: a.opensOn ? longDay(a.opensOn) : undefined,
      }).title,
    ]),
  );

  return (
    <>
      {pulse ? <StartHere pulseId={pulse.id} readinessId={readinessRound?.id} /> : null}
      <ul className="divide-y rounded-xl border bg-card shadow-sm">
        {shown.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <Link href={`/dashboard/assessments/${a.id}`} className="font-medium underline-offset-4 hover:underline">
              {a.name}
            </Link>
            {next.has(a.id) ? (
              <span className="order-last basis-full text-sm" data-testid="home-next-step">
                <span className="font-medium text-brass-foreground">Next:</span> {next.get(a.id)}
              </span>
            ) : null}
            <span className="text-sm text-muted-foreground">
              {a.responses} {a.responses === 1 ? "response" : "responses"} · {STATUS_LABEL[a.status]}
              {a.round > 1 ? ` · Round ${a.round}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <SeeAll href="/dashboard/assessments" total={assessments.length} limit={limit} what="assessments" />
      {limit && assessments.some((a) => passesFloor(a.responses)) ? (
        <p className="mt-2 text-sm text-muted-foreground">
          Looking for something in your results?{" "}
          <Link
            href="/dashboard/ask"
            className="inline-block py-1 font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Ask in your own words
          </Link>
        </p>
      ) : null}
    </>
  );
}

/** Shown while the sample assessments are here: where to look first. */
function StartHere({ pulseId, readinessId }: { pulseId: string; readinessId?: string }) {
  const steps = [
    {
      href: `/dashboard/assessments/${pulseId}/results`,
      label: "See a finished report",
      text: "Team pulse (sample) already has answers: scores, gaps and comment themes.",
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
      {isDemo() ? null : <RemoveSampleButton />}
    </section>
  );
}

/** A page action that the sidebar already offers on wide screens, so it shows only on phones. */
export function NewAssessmentButton() {
  return (
    <Button asChild className="lg:hidden">
      <Link href="/dashboard/assessments/new">New assessment</Link>
    </Button>
  );
}
