import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPlanActions } from "@/lib/data/plan-actions";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { cn } from "@/lib/utils";
import { ActionList } from "./action-list";

export const metadata: Metadata = { title: "Actions · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function ActionsPage({ searchParams }: PageProps<"/dashboard/actions">) {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 id="page-heading" tabIndex={-1} className="outline-hidden text-3xl font-semibold">Actions</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Every action from your saved survey and change plans, the messages and training you planned, and what managers agreed with their
          teams, so you can see what&apos;s late and what&apos;s next. Change a name or a date in the plan itself.
        </p>
        <PrintPageButton />
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Actions searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Actions({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const show = (await searchParams).show === "done" ? "done" : "open";
  const practitioner = await requirePractitioner();
  const actions = await listPlanActions(getDb(), practitioner.orgId);
  if (!actions.length) {
    return (
      <div className="max-w-xl space-y-2 rounded-xl border bg-card p-6 shadow-sm" data-testid="no-actions">
        <h2 className="text-xl font-semibold">No actions yet</h2>
        <p className="text-sm">
          Actions appear here once you save a plan, or plan messages and training for a change. Open the action plan of a{" "}
          <Link href="/dashboard/assessments" className={linkClass}>
            survey
          </Link>{" "}
          with at least 5 responses, or a{" "}
          <Link href="/dashboard/changes" className={linkClass}>
            change project
          </Link>
          .
        </p>
      </div>
    );
  }
  const shown = actions.filter((a) => (a.status === "done") === (show === "done"));
  return (
    <div className="space-y-8">
      <nav aria-label="Which actions" className="flex gap-6 border-b print:hidden">
        {(["open", "done"] as const).map((s) => (
          <Link
            key={s}
            href={s === "open" ? "/dashboard/actions" : "/dashboard/actions?show=done"}
            aria-current={show === s ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 border-transparent pb-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              show === s ? "border-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {s === "open" ? "Open" : "Done"}
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <p className="text-sm" data-testid="none-shown">
          {show === "done" ? "Nothing is done yet." : "Nothing is open. Every action is done."}
        </p>
      ) : null}
      <ActionList key={show} actions={actions} today={isoDay(new Date())} show={show} />
    </div>
  );
}
