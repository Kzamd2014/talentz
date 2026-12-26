import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessment, isAcceptingAnswers } from "@/lib/data/assessments";
import { getCodeCounts } from "@/lib/data/access-codes";
import { getInviteCounts } from "@/lib/data/invites";
import { getAssessmentChange } from "@/lib/data/changes";
import { getSurveyTraining } from "@/lib/data/training";
import { hasReadinessView } from "@/lib/data/readiness";
import { getResults } from "@/lib/data/results";
import { nextRound } from "@/lib/data/schedule";
import { isDemo } from "@/lib/demo";
import { nextStep } from "@/lib/guide/next-step";
import { ANONYMITY_FLOOR } from "@/lib/privacy/floor";
import { NextStepCard } from "./next-step-card";
import { isUuid } from "@/lib/ids";
import Link from "next/link";
import { RerunButton } from "./rerun-button";
import { ONGOING_LINK_DAYS } from "@/lib/survey/ongoing";
import { DeleteDraft } from "./delete-draft";
import { OngoingChoice } from "./ongoing-choice";
import { SchedulePanel } from "./schedule-panel";
import { StatusControls } from "./status-controls";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { longDay } from "@/lib/survey/schedule";
import { PageSkeleton } from "@/components/page-skeleton";

export const metadata: Metadata = { title: "Assessment · Talentz" };

export default function OverviewPage({ params }: PageProps<"/dashboard/assessments/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview params={params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const a = await getAssessment(db, practitioner.orgId, id);
  if (!a) notFound();
  // An ongoing survey's count is the one in its results: read them first, so a batch that is due is counted.
  if (a.ongoing) await getResults(db, practitioner.orgId, id);
  const [emailCounts, codeCounts, inChange, training, readiness, next] = await Promise.all([
    getInviteCounts(db, practitioner.orgId, id).then((c) => c!),
    getCodeCounts(db, practitioner.orgId, id).then((c) => c!),
    getAssessmentChange(db, practitioner.orgId, id),
    getSurveyTraining(db, practitioner.orgId, id),
    hasReadinessView(db, practitioner.orgId, id),
    nextRound(db, practitioner.orgId, id),
  ]);
  // Access codes count as invited and sent: each one is handed out on a card.
  const counts = {
    ...emailCounts,
    invited: emailCounts.invited + codeCounts.codes,
    sent: emailCounts.sent + codeCounts.codes,
  };
  const accepting = isAcceptingAnswers(a);
  const pastCloseDate = a.status === "open" && !accepting;
  const status = pastCloseDate ? "closed" : a.status;
  const step = nextStep({ status, ...counts, floor: ANONYMITY_FLOOR, readiness, ongoing: a.ongoing, opensOn: a.opensOn ? longDay(a.opensOn) : undefined });

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">{a.name}</h1>
        {a.round > 1 ? (
          <p className="text-sm text-muted-foreground" data-testid="round-text">
            Round {a.round}
            {a.parentAssessmentId ? (
              <>
                {" "}
                ·{" "}
                <Link href={`/dashboard/assessments/${a.parentAssessmentId}`} className="underline underline-offset-4">
                  See round {a.round - 1}
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        {inChange ? (
          <p className="text-sm text-muted-foreground" data-testid="change-link">
            {inChange.roundLabel ? `${inChange.roundLabel} for the change ` : "Part of the change "}
            <Link href={`/dashboard/changes/${inChange.id}`} className="underline underline-offset-4">
              {inChange.name}
            </Link>
          </p>
        ) : null}
        {training ? (
          <p className="text-sm text-muted-foreground" data-testid="training-link">
            Part of the training program{" "}
            <Link href={`/dashboard/training/${training.id}`} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {training.name}
            </Link>
          </p>
        ) : null}
      </div>

      <NextStepCard step={step} base={`/dashboard/assessments/${a.id}`} />

      <dl className="grid divide-y rounded-xl border bg-card shadow-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <dt className="text-sm text-muted-foreground">{a.ongoing ? "Responses in the results" : "Responses"}</dt>
          <dd className="mt-1 font-serif text-4xl font-semibold tabular-nums" data-testid="response-count">{counts.responses}</dd>
        </div>
        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <dt className="text-sm text-muted-foreground">{a.ongoing ? "People on the list now" : "People invited"}</dt>
          <dd className="mt-1 font-serif text-4xl font-semibold tabular-nums">{counts.invited}</dd>
        </div>
        <div className="px-5 py-4 sm:px-6 sm:py-5">
          <dt className="text-sm text-muted-foreground">Links sent</dt>
          <dd className="mt-1 font-serif text-4xl font-semibold tabular-nums">{counts.sent}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">
        {a.ongoing
          ? `This survey stays open as people come and go. New answers are added in batches of 5 or more, once the calendar quarter they were given in has ended, and Talentz doesn't say how many are waiting. People leave the list ${ONGOING_LINK_DAYS} days after their link is sent, whether or not they answered.`
          : null}
        {codeCounts.codes > 0 ? `Includes ${codeCounts.codes} access ${codeCounts.codes === 1 ? "code" : "codes"}. ` : ""}
        {a.ongoing ? null : "Talentz counts responses but never shows who has answered. Results appear once at least 5 people respond."}
      </p>

      {a.status === "draft" && a.kind === "survey" && !a.opensOn ? <OngoingChoice assessmentId={a.id} ongoing={a.ongoing} /> : null}

      {/* A round that opens by itself has nothing to open or close by hand yet. */}
      {a.opensOn ? null : (
        <StatusControls
          ongoing={a.ongoing}
          assessmentId={a.id}
          status={status}
          closeAt={a.closeAt ? a.closeAt.toISOString() : null}
        />
      )}

      {a.kind === "survey" && !a.ongoing ? (
        <SchedulePanel
          assessmentId={a.id}
          draft={a.status === "draft"}
          laterRound={a.parentAssessmentId !== null}
          current={
            a.opensOn && a.repeatMonths && a.openDays
              ? { opensOn: a.opensOn, everyMonths: a.repeatMonths, openDays: a.openDays, samePeople: a.repeatPeople === true }
              : null
          }
          next={next}
          today={isoDay(new Date())}
          demo={isDemo()}
        />
      ) : null}

      {a.status !== "draft" && !next?.opensOn ? <RerunButton assessmentId={a.id} round={a.round} changeName={inChange?.name} feedback360={a.kind === "feedback_360"} /> : null}

      {a.status === "draft" && !a.opensOn ? <DeleteDraft assessmentId={a.id} people={emailCounts.invited} codes={codeCounts.codes} /> : null}
    </div>
  );
}
