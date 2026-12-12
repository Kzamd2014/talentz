import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessment, isAcceptingAnswers } from "@/lib/data/assessments";
import { getInviteCounts } from "@/lib/data/invites";
import { isUuid } from "@/lib/ids";
import Link from "next/link";
import { RerunButton } from "./rerun-button";
import { StatusControls } from "./status-controls";

export const metadata: Metadata = { title: "Assessment · Talentz" };

export default function OverviewPage({ params }: PageProps<"/dashboard/assessments/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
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
  const counts = (await getInviteCounts(db, practitioner.orgId, id))!;
  const accepting = isAcceptingAnswers(a);
  const pastCloseDate = a.status === "open" && !accepting;

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{a.name}</h1>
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
      </div>

      <dl className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border p-4">
          <dt className="text-sm text-muted-foreground">Responses</dt>
          <dd className="text-3xl font-semibold" data-testid="response-count">{counts.responses}</dd>
        </div>
        <div className="rounded-lg border p-4">
          <dt className="text-sm text-muted-foreground">People invited</dt>
          <dd className="text-3xl font-semibold">{counts.invited}</dd>
        </div>
        <div className="rounded-lg border p-4">
          <dt className="text-sm text-muted-foreground">Links sent</dt>
          <dd className="text-3xl font-semibold">{counts.sent}</dd>
        </div>
      </dl>
      <p className="text-sm text-muted-foreground">
        Talentz counts responses but never shows who has answered. Results appear once at least 5 people respond.
      </p>

      <StatusControls
        assessmentId={a.id}
        status={pastCloseDate ? "closed" : a.status}
        closeAt={a.closeAt ? a.closeAt.toISOString() : null}
      />

      {a.status !== "draft" ? <RerunButton assessmentId={a.id} round={a.round} /> : null}
    </div>
  );
}
