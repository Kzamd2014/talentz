import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getManagerRole, READINESS_LABELS } from "@/lib/data/succession";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "Succession · Talentz" };

export default function ManagerRolePage({ params }: PageProps<"/manager/succession/[id]">) {
  return (
    <div className="max-w-3xl space-y-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/manager" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>Your teams
        </Link>
      </p>
      <Suspense fallback={<PageSkeleton />}>
        <Role params={params} />
      </Suspense>
    </div>
  );
}

/** A key role on one of the manager's teams, read-only. Checked on every request. */
async function Role({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manager = await requireManager();
  if (!isUuid(id)) notFound();
  const role = await getManagerRole(getDb(), manager.orgId, manager.userId, id);
  if (!role) notFound();
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{role.title}</h1>
        <p className="text-muted-foreground" data-testid="manager-role-summary">
          {role.team} · Held by {role.holder ?? "no one"}
        </p>
        <p className="text-sm text-muted-foreground">Your people team keeps this plan. You can see it but not change it.</p>
      </header>
      {role.successors.length ? (
        <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="manager-successors">
          {role.successors.map((s, i) => (
            <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 p-4">
              <span>{s.person}</span>
              <span className="text-sm text-muted-foreground">
                {s.team} · {READINESS_LABELS[s.readiness]}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {role.others ? (
        <p className="text-sm" data-testid="manager-other-successors">
          {role.others === 1 ? "1 more possible successor is" : `${role.others} more possible successors are`} outside your teams. Your people team
          keeps their details.
        </p>
      ) : null}
      {!role.successors.length && !role.others ? <p className="text-sm">No successors named yet.</p> : null}
    </div>
  );
}
