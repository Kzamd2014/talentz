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
import { listImpacts } from "@/lib/data/change-impacts";
import { getSavedChangePlan } from "@/lib/data/change-plan";
import { nextChangeStep } from "@/lib/guide/next-change-step";
import { isUuid } from "@/lib/ids";
import { StepCard } from "@/components/step-card";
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

/** The change's own pages, in the order the work usually goes. Add a new page to the group it fits. */
const PAGES: { title: string; links: { page: string; label: string; about: string }[] }[] = [
  {
    title: "Understand it",
    links: [
      { page: "affected", label: "Who is affected", about: "Which groups, and how much changes for them" },
      { page: "stakeholders", label: "Stakeholder map", about: "Who has influence, and where they stand" },
      { page: "checks", label: "Sponsor and risk", about: "Whether it has backing, and what could trip it up" },
    ],
  },
  {
    title: "Plan it",
    links: [
      { page: "plan", label: "Change plan", about: "Actions, with who does them and by when" },
      { page: "comms", label: "Messages and training", about: "Who hears what, and who needs practice" },
      { page: "rehearsal", label: "Rehearse an announcement", about: "See how a draft may land before you send it" },
    ],
  },
  {
    title: "Follow it",
    links: [
      { page: "adoption", label: "Adoption", about: "Whether people are using the change" },
      { page: "report", label: "Change report", about: "One page to share with leaders" },
    ],
  },
];

type Event =
  | { kind: "start"; date: string }
  | { kind: "go-live"; date: string }
  | { kind: "assessment"; date: string; assessment: ChangeAssessment };

async function Change({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, unattached, impacts, plan] = await Promise.all([
    getChange(db, practitioner.orgId, id),
    listUnattachedAssessments(db, practitioner.orgId),
    listImpacts(db, practitioner.orgId, id),
    getSavedChangePlan(db, practitioner.orgId, id),
  ]);
  if (!change) notFound();

  const step = nextChangeStep({ groups: impacts?.impacts.length ?? 0, assessments: change.assessments.length, planSaved: plan !== null });
  const stepHref = (to: "affected" | "plan" | "assessment") => (to === "assessment" ? `/dashboard/assessments/new?change=${id}` : `/dashboard/changes/${id}/${to}`);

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

      {step ? (
        <StepCard
          title={step.title}
          text={step.text}
          action={{ label: step.action.label, href: stepHref(step.action.to) }}
          secondary={step.secondary ? { label: step.secondary.label, href: stepHref(step.secondary.to) } : undefined}
        />
      ) : null}

      <nav aria-label="Pages for this change" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {PAGES.map((group) => (
          <section key={group.title} aria-labelledby={`change-pages-${group.links[0].page}`} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
            <h2 id={`change-pages-${group.links[0].page}`} className="text-lg font-semibold">
              {group.title}
            </h2>
            <ul className="space-y-2.5">
              {group.links.map((l) => (
                <li key={l.page}>
                  <Link
                    href={`/dashboard/changes/${id}/${l.page}`}
                    className="inline-block py-0.5 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    {l.label}
                  </Link>
                  <p className="text-sm text-muted-foreground">{l.about}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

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
