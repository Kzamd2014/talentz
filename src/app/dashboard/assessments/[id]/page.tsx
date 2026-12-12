import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessment, isAcceptingAnswers } from "@/lib/data/assessments";
import { getInviteCounts } from "@/lib/data/invites";
import { isUuid } from "@/lib/ids";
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
      <h1 className="text-2xl font-semibold">{a.name}</h1>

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
    </div>
  );
}
