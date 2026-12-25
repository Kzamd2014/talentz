import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type ChangeAssessment, getChange, listUnattachedAssessments } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { AssessmentControls, AttachForm, RoundLabelOptions, TIMELINE_HEADING_ID, TimelineChanges } from "./change-controls";
import { PageSkeleton } from "@/components/page-skeleton";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `${change.name} · Change project · Talentz` : "Change project · Talentz" };
}

export default function ChangePage({ params }: PageProps<"/dashboard/changes/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Change params={params} />
    </Suspense>
  );
}

const STATUS = { draft: "Draft", open: "Collecting responses", closed: "Closed" } as const;
/** Dates are calendar days; show them as written, whatever the server's time zone. */
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

type Event =
  | { kind: "start"; date: string }
  | { kind: "go-live"; date: string }
  | { kind: "assessment"; date: string; assessment: ChangeAssessment };

async function Change({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, unattached] = await Promise.all([getChange(db, practitioner.orgId, id), listUnattachedAssessments(db, practitioner.orgId)]);
  if (!change) notFound();

  const order = { start: 0, assessment: 1, "go-live": 2 } as const;
  const events: Event[] = (
    [
    { kind: "start" as const, date: change.startDate },
    ...(change.goLiveDate ? [{ kind: "go-live" as const, date: change.goLiveDate }] : []),
    ...change.assessments.map((a) => ({ kind: "assessment" as const, date: dayOf(a.createdAt), assessment: a })),
    ] as Event[]
  ).sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <BackLink href="/dashboard/changes">Change projects</BackLink>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">{change.name}</h1>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/stakeholders`}>Stakeholder map</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/affected`}>Who is affected</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/checks`}>Sponsor and risk</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/adoption`}>Adoption</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/plan`}>Change plan</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/comms`}>Messages and training</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/rehearsal`}>Rehearse an announcement</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/report`}>Change report</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/ask?about=${id}`}>Ask about this change</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/dashboard/changes/${id}/edit`}>Edit details</Link>
            </Button>
          </div>
        </div>
        {change.description ? <p className="max-w-2xl whitespace-pre-line">{change.description}</p> : null}
        <p className="text-sm text-muted-foreground" data-testid="change-dates">
          Starts {day(change.startDate)}
          {change.goLiveDate ? ` · Goes live ${day(change.goLiveDate)}` : " · No go-live date yet"}
        </p>
        {change.goLiveDate && change.goLiveDate >= dayOf(new Date()) ? (
          <AddToCalendar href={`/dashboard/calendar/go-live/${id}`} label="Add go-live date to calendar" mayChange />
        ) : null}
      </header>

      <section aria-labelledby={TIMELINE_HEADING_ID} className="space-y-4">
        <TimelineChanges>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id={TIMELINE_HEADING_ID} tabIndex={-1} className="text-xl font-semibold outline-none">
            Timeline
          </h2>
          <Button asChild>
            <Link href={`/dashboard/assessments/new?change=${id}`}>New assessment for this change</Link>
          </Button>
        </div>
        <RoundLabelOptions />
        <ol className="relative space-y-4 border-l-2 border-border pl-6" data-testid="change-timeline">
          {events.map((e) => (
            <li key={e.kind === "assessment" ? e.assessment.id : e.kind} className="relative">
              <span
                aria-hidden="true"
                className={`absolute top-1.5 -left-[31px] size-3 rounded-full ring-4 ring-background ${e.kind === "assessment" ? "bg-primary" : "bg-brass"}`}
              />
              {e.kind === "start" ? (
                <p>
                  <span className="font-medium">Change starts</span>{" "}
                  <span className="text-sm text-muted-foreground">{day(e.date)}</span>
                </p>
              ) : e.kind === "go-live" ? (
                <p>
                  <span className="font-medium">Go-live</span> <span className="text-sm text-muted-foreground">{day(e.date)}</span>
                </p>
              ) : (
                <div className="space-y-2 rounded-xl border bg-card p-4 shadow-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p>
                      {e.assessment.roundLabel ? <span className="mr-2 rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">{e.assessment.roundLabel}</span> : null}
                      <Link href={`/dashboard/assessments/${e.assessment.id}`} className="font-medium underline-offset-4 hover:underline">
                        {e.assessment.name}
                      </Link>
                      {e.assessment.round > 1 ? <span className="text-sm text-muted-foreground"> · Round {e.assessment.round}</span> : null}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Created {day(e.date)} · {STATUS[e.assessment.status]} · {e.assessment.responses}{" "}
                      {e.assessment.responses === 1 ? "response" : "responses"}
                    </p>
                  </div>
                  <AssessmentControls changeId={id} assessmentId={e.assessment.id} name={e.assessment.name} label={e.assessment.roundLabel} />
                </div>
              )}
            </li>
          ))}
        </ol>
        {change.assessments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No assessments yet. Create one for this change, or add one you already have.</p>
        ) : null}
        </TimelineChanges>
      </section>

      <section aria-labelledby="attach-heading" className="max-w-2xl space-y-3 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="attach-heading" className="text-lg font-semibold">
          Add an assessment you already have
        </h2>
        <AttachForm changeId={id} options={unattached} />
      </section>
    </div>
  );
}
