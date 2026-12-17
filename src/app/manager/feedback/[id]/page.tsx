import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { FeedbackReport } from "@/components/report/feedback-report";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getSharedReport } from "@/lib/data/feedback-report";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "360 report · Talentz" };

export default function ManagerFeedbackPage({ params }: PageProps<"/manager/feedback/[id]">) {
  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/manager" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>Your teams
        </Link>
      </p>
      <Suspense fallback={<PageSkeleton />}>
        <Report params={params} />
      </Suspense>
    </div>
  );
}

/** A 360 report the person chose to share with this manager. Checked on every request. */
async function Report({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manager = await requireManager();
  if (!isUuid(id)) notFound();
  const shared = await getSharedReport(getDb(), manager.orgId, manager.userId, id);
  if (!shared) notFound();
  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">360 feedback for {shared.person}</h1>
        <p className="text-muted-foreground">
          {shared.person} chose to share this report with you. It stops showing here if they stop sharing or change team. You see all raters combined, never by group, and a
          competency only where enough people rated it, because you may have been one of the raters.
        </p>
      </header>
      {shared.results.state === "ready" && shared.report ? (
        <FeedbackReport results={shared.results} report={shared.report} name={shared.person} />
      ) : (
        <p data-testid="manager-360-waiting">The report shows here once the 360 has closed with at least 5 people&apos;s answers.</p>
      )}
    </div>
  );
}
