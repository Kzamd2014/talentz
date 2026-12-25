import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPeople, listTeams } from "@/lib/data/people";
import { candidates, getRole, READINESS_LABELS } from "@/lib/data/succession";
import { findRoleByTitle } from "@/lib/data/role-profiles";
import { isUuid } from "@/lib/ids";
import { levelLabel } from "@/lib/roles/profiles";
import { PlanLive } from "../../plans/plan-forms";
import { AddSuccessorForm, DeleteRole, RemoveSuccessor, RoleForm, SuccessorEditForm } from "../succession-forms";

export const metadata: Metadata = { title: "Key role · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function RolePage({ params }: PageProps<"/dashboard/succession/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Role params={params} />
    </Suspense>
  );
}

async function Role({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const role = await getRole(db, practitioner.orgId, id);
  if (!role) notFound();
  const [profile, teams, people, open] = await Promise.all([findRoleByTitle(db, practitioner.orgId, role.title), listTeams(db, practitioner.orgId), listPeople(db, practitioner.orgId), candidates(db, practitioner.orgId, id)]);
  return (
    <div className="space-y-8">
      <PlanLive />
      <div className="space-y-3">
        <BackLink href="/dashboard/succession">Succession</BackLink>
        <h1 className="text-3xl font-semibold">{role.title}</h1>
        <p className="text-muted-foreground" data-testid="role-summary">
          {role.team ?? "No team"} · Held by {role.holder ?? "no one"} · {role.bench.readyNow} ready now, {role.bench.readyLater} ready later
        </p>
        <PrintPageButton />
      </div>

      <section aria-labelledby="asks-heading" className="space-y-3">
        <h2 id="asks-heading" className="text-xl font-semibold">
          What the role asks for
        </h2>
        {profile ? (
          <>
            <ul className="grid max-w-3xl gap-x-8 gap-y-1 text-sm sm:grid-cols-2" data-testid="role-asks">
              {profile.competencies.map((c) => (
                <li key={c.name} className="flex justify-between gap-3 border-b py-1">
                  <span>{c.name}</span>
                  <span className="whitespace-nowrap text-muted-foreground">{levelLabel(c.level)}</span>
                </li>
              ))}
            </ul>
            <p className="text-sm print:hidden">
              From the role profile with the same title.{" "}
              <Link href={`/dashboard/roles/${profile.id}`} className={linkClass}>
                Open the profile
              </Link>{" "}
              or{" "}
              {/* The form asks who it's for, so no address says who is being considered. */}
              <Link href={`/dashboard/roles/${profile.id}/plan`} className={linkClass}>
                start a development plan from it
              </Link>
              .
            </p>
          </>
        ) : (
          <p className="text-sm" data-testid="no-role-asks">
            No role profile is called {role.title}.{" "}
            <Link href={`/dashboard/roles/new?title=${encodeURIComponent(role.title)}`} className={`print:hidden ${linkClass}`}>
              Write one
            </Link>
          </p>
        )}
      </section>

      <section aria-labelledby="successors-heading" className="space-y-4">
        <h2 id="successors-heading" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          Successors
        </h2>
        {role.successors.length ? (
          <ul className="space-y-4" data-testid="successors">
            {role.successors.map((s) => (
              <li key={s.id} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{s.person}</h3>
                  <span className="text-sm text-muted-foreground">
                    {s.team ?? "No team"} · {READINESS_LABELS[s.readiness]}
                  </span>
                </div>
                <p className="text-sm print:hidden">
                  {s.planId ? (
                    <Link href={`/dashboard/plans/${s.planId}`} className={linkClass}>
                      Development plan<span className="sr-only"> for {s.person}</span>
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">No open development plan.</span>
                  )}
                </p>
                <div className="print:hidden">
                  <SuccessorEditForm roleId={role.id} successorId={s.id} person={s.person} values={{ readiness: s.readiness, note: s.note }} />
                </div>
                {s.note ? <p className="hidden text-sm print:block">{s.note}</p> : null}
                <div className="print:hidden">
                  <RemoveSuccessor successorId={s.id} person={s.person} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">No successors yet.</p>
        )}
      </section>

      <section aria-labelledby="add-successor-heading" className="space-y-4 print:hidden">
        <h2 id="add-successor-heading" className="text-xl font-semibold">
          Add a successor
        </h2>
        <AddSuccessorForm roleId={role.id} people={open.map((p) => ({ id: p.id, label: p.team ? `${p.label} (${p.team})` : p.label }))} />
      </section>

      <section aria-labelledby="edit-role-heading" className="space-y-4 print:hidden">
        <h2 id="edit-role-heading" className="text-xl font-semibold">
          Edit the role
        </h2>
        <RoleForm
          roleId={role.id}
          teams={teams.map((t) => ({ id: t.id, label: t.name }))}
          people={people.map((p) => ({ id: p.id, label: p.name }))}
          values={{ title: role.title, teamId: role.teamId, holderId: role.holderId }}
        />
        <DeleteRole roleId={role.id} title={role.title} />
      </section>
    </div>
  );
}
