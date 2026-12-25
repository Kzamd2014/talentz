import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SendToTasks } from "@/components/tasks/send-to-tasks";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { getChangePlan } from "@/lib/data/change-plan";
import { planTasks } from "@/lib/data/task-files";
import { isUuid } from "@/lib/ids";
import { ChangePlanEditor } from "./change-plan-editor";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/plan">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const view = isUuid(id) ? await getChangePlan(getDb(), practitioner.orgId, id) : null;
  return { title: view ? `Change plan · ${view.name} · Talentz` : "Change plan · Talentz" };
}

export default function ChangePlanPage({ params }: PageProps<"/dashboard/changes/[id]/plan">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <Plan params={params} />
    </Suspense>
  );
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

async function Plan({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [view, ai] = await Promise.all([getChangePlan(db, practitioner.orgId, id), getAiSettingsView(db, practitioner.orgId)]);
  if (!view) notFound();
  const file = view.saved ? await planTasks(db, practitioner.orgId, "change-plan", id) : null;
  const basis = view.round
    ? `the ${view.round} readiness round's lowest areas and comment themes`
    : "your stakeholder map and adoption measures (no readiness round has 5 or more responses yet)";

  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/dashboard" className={linkClass}>
            Dashboard
          </Link>{" "}
          /{" "}
          <Link href={`/dashboard/changes/${id}`} className={linkClass}>
            {view.name}
          </Link>{" "}
          / Change plan
        </p>
        <h1 className="text-3xl font-semibold">Change plan: {view.name}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground" data-testid="change-plan-source">
          {view.saved
            ? "Your saved plan."
            : `A draft built from ${basis}, the stakeholders with high influence and low support, and adoption measures behind target. Edit it and save. Nothing is saved until you do.`}
          {ai.hasKey ? " Draft with AI sends only overall scores, theme names, measures and stakeholder positions, never names, groups or notes." : ""}
        </p>
        {view.pseudonymous ? (
          <p className="max-w-3xl text-sm text-muted-foreground" data-testid="change-plan-codes">
            Pseudonymous mode is on. Use codes in this plan: a name you type stays as you typed it, for everyone who can see the plan.
          </p>
        ) : null}
      </header>
      <ChangePlanEditor changeId={id} initial={view.plan.items} saved={view.saved} aiEnabled={ai.hasKey} />
      <SendToTasks kind="change-plan" id={id} saved={view.saved} count={file?.tasks.length ?? 0} leftOut={file?.leftOut} />
    </div>
  );
}
