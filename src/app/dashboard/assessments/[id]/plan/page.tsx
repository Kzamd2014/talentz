import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { getPlan } from "@/lib/data/plan";
import { isUuid } from "@/lib/ids";
import { PlanEditor } from "./plan-editor";
import { PageSkeleton } from "@/components/page-skeleton";
import { SendToTasks } from "@/components/tasks/send-to-tasks";

export const metadata: Metadata = { title: "Action plan · Talentz" };

export default function PlanPage({ params }: PageProps<"/dashboard/assessments/[id]/plan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Plan params={params} />
    </Suspense>
  );
}

async function Plan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const [view, ai] = await Promise.all([
    getPlan(getDb(), practitioner.orgId, id),
    getAiSettingsView(getDb(), practitioner.orgId),
  ]);
  if (view.state === "not-found") notFound();

  if (view.state === "locked") {
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-semibold">Action plan</h1>
        <section className="max-w-xl space-y-2 rounded-xl border bg-card p-6 shadow-sm" data-testid="plan-locked">
          <h2 className="text-xl font-semibold">The action plan unlocks at {view.needed} responses</h2>
          <p className="text-sm">
            A draft plan is built from the results, so it appears once at least {view.needed} people have answered. So
            far {view.responses} {view.responses === 1 ? "has" : "have"}.
          </p>
          <Link
            href={`/dashboard/assessments/${id}`}
            className="inline-block py-1 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            See what to do next
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Action plan: {view.name}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground" data-testid="plan-source">
          {view.saved
            ? "Your saved plan. It appears at the end of the report."
            : "A draft built from the largest gaps and the biggest comment themes, with ideas from the template. Edit it, put the priorities in order, and save. Nothing is saved until you do."}
        </p>
      </header>
      <PlanEditor assessmentId={id} initial={view.plan.items} progress={view.progress} saved={view.saved} aiEnabled={ai.hasKey} />
      <SendToTasks kind="action-plan" id={id} saved={view.saved} count={view.plan.items.length} />
    </div>
  );
}
