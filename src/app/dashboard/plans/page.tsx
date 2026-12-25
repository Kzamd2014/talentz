import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScrollTable } from "@/components/scroll-table";
import { BackToDashboard } from "@/components/back-link";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPlans } from "@/lib/data/dev-plans";

export const metadata: Metadata = { title: "Development plans · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const DONE = { "plan-deleted": "Plan deleted." } as const;

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export default function PlansPage({ searchParams }: PageProps<"/dashboard/plans">) {
  return (
    <div className="space-y-8">
      <BackToDashboard />
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Development plans</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          A plan is about one person by name, so it is not anonymous. Start one from a person on{" "}
          <Link href="/dashboard/people" className={linkClass}>
            People and teams
          </Link>
          . Plans are never filled from survey answers.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Plans searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Plans({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { done } = await searchParams;
  const doneMessage = typeof done === "string" && done in DONE ? DONE[done as keyof typeof DONE] : "";
  const practitioner = await requirePractitioner();
  const plans = await listPlans(getDb(), practitioner.orgId);
  return (
    <div className="space-y-6">
      {doneMessage ? (
        <>
          <p id="plans-done" tabIndex={-1} className="text-sm font-medium outline-none" data-testid="plans-done">
            {doneMessage}
          </p>
          <FocusOnMount id="plans-done" />
        </>
      ) : null}
      {plans.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="no-plans">
          No plans yet.
        </p>
      ) : (
        <ScrollTable label="Table of development plans" className="rounded-lg border">
          <table className="w-full text-sm" data-testid="plans-table">
            <caption className="sr-only">Development plans</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Person
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Plan
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Goals
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Review
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-3 py-2">{p.personName}</td>
                  <td className="px-3 py-2">
                    <Link href={`/dashboard/plans/${p.id}`} className={linkClass}>
                      {p.title}
                      <span className="sr-only"> for {p.personName}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{p.goals}</td>
                  <td className="px-3 py-2">{p.reviewOn ? day(p.reviewOn) : "Not set"}</td>
                  <td className="px-3 py-2">{p.status === "open" ? "Open" : "Closed"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </div>
  );
}
