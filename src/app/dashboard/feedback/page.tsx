import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScrollTable } from "@/components/scroll-table";
import { BackToDashboard } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { buttonVariants } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { list360s } from "@/lib/data/feedback";

export const metadata: Metadata = { title: "360 feedback · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const STATUS = { draft: "Draft", open: "Open", closed: "Closed" } as const;

export default function FeedbackPage() {
  return (
    <div className="space-y-8">
      <BackToDashboard />
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">360 feedback</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Feedback on one person from their manager, peers, direct reports and others. Raters answer anonymously; each
          group shows only with 5 or more answers, and comments appear as themes, never word for word. The person sees
          their own report on a private link.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/dashboard/feedback/new" className={buttonVariants()} data-testid="start-360">
            Start a 360
          </Link>
          <Link href="/dashboard/feedback/cohorts" className={buttonVariants({ variant: "outline" })}>
            Cohort roll-ups
          </Link>
          <Link href="/dashboard/feedback/fairness" className={buttonVariants({ variant: "outline" })}>
            Fairness check
          </Link>
        </div>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const practitioner = await requirePractitioner();
  const rows = await list360s(getDb(), practitioner.orgId);
  if (!rows.length) {
    return (
      <p className="text-sm" data-testid="no-360s">
        No 360s yet. Start one for someone on your{" "}
        <Link href="/dashboard/people" className={linkClass}>
          people list
        </Link>
        .
      </p>
    );
  }
  return (
    <ScrollTable label="Table of 360s" className="rounded-lg border">
      <table className="w-full text-sm" data-testid="feedback-table">
        <caption className="sr-only">360 feedback, newest first</caption>
        <thead className="bg-muted/50 text-left">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">For</th>
            <th scope="col" className="px-4 py-2 font-medium">Status</th>
            <th scope="col" className="px-4 py-2 font-medium">Raters</th>
            <th scope="col" className="px-4 py-2 font-medium">Started</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-2">
                <Link href={`/dashboard/assessments/${r.id}`} className={linkClass}>
                  {r.person}
                </Link>
              </td>
              <td className="px-4 py-2">{STATUS[r.status]}</td>
              <td className="px-4 py-2">{r.raters}</td>
              <td className="px-4 py-2">{r.createdAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}
