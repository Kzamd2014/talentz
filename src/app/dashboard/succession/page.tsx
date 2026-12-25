import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ScrollTable } from "@/components/scroll-table";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPeople, listTeams } from "@/lib/data/people";
import { listRoles, successionSummary } from "@/lib/data/succession";
import { RoleForm } from "./succession-forms";

export const metadata: Metadata = { title: "Succession · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function SuccessionPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Succession</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          List the roles that matter most, then name possible successors from your people list with how ready they are: ready now, in 1-2
          years, or in 3+ years. Bench strength shows how covered each role is. Managers see roles on their own teams, read-only.
        </p>
        <PrintPageButton />
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Roles />
      </Suspense>
    </div>
  );
}

async function Roles() {
  const practitioner = await requirePractitioner();
  const db = getDb();
  const [roles, teams, people] = await Promise.all([listRoles(db, practitioner.orgId), listTeams(db, practitioner.orgId), listPeople(db, practitioner.orgId)]);
  const summary = successionSummary(roles);
  return (
    <div className="space-y-8">
      {roles.length ? (
        <>
          <section aria-labelledby="summary-heading" className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
            <h2 id="summary-heading" className="font-semibold">
              Summary
            </h2>
            <p className="text-sm" data-testid="succession-summary">
              {summary.roles} key {summary.roles === 1 ? "role" : "roles"}. {summary.noReadyNow.length} with no one ready now
              {summary.noSuccessor ? `, ${summary.noSuccessor} with no successor at all` : ""}.
            </p>
            {summary.noReadyNow.length ? (
              <p className="text-sm">
                No one ready now: {summary.noReadyNow.map((r) => r.title).join(", ")}
              </p>
            ) : null}
            <p className="text-sm print:hidden">
              <Link href="/dashboard/succession/what-if" className={linkClass}>
                Try a what-if
              </Link>{" "}
              to see which roles would lose cover if someone left or moved. Nothing is saved.
            </p>
          </section>
          <section aria-labelledby="roles-heading" className="space-y-3">
            <h2 id="roles-heading" className="text-xl font-semibold">
              Key roles and bench strength
            </h2>
            <ScrollTable label="Table of key roles" className="rounded-lg border">
              <table className="w-full text-sm" data-testid="roles-table">
                <caption className="sr-only">Key roles, with how many successors are ready now and ready later</caption>
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th scope="col" className="px-2 py-2 sm:px-4 font-medium">Role</th>
                    <th scope="col" className="hidden px-2 py-2 font-medium sm:table-cell sm:px-4">Team</th>
                    <th scope="col" className="px-2 py-2 sm:px-4 font-medium">Current holder</th>
                    <th scope="col" className="px-2 py-2 sm:px-4 text-right font-medium">Ready now</th>
                    <th scope="col" className="px-2 py-2 sm:px-4 text-right font-medium">Ready later</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {roles.map((r) => (
                    <tr key={r.id}>
                      <th scope="row" className="px-2 py-2 sm:px-4 text-left font-normal">
                        <Link href={`/dashboard/succession/${r.id}`} className={linkClass}>
                          {r.title}
                        </Link>
                        <span className="block text-muted-foreground sm:hidden">{r.team ?? "No team"}</span>
                      </th>
                      <td className="hidden px-2 py-2 sm:table-cell sm:px-4">{r.team ?? "No team"}</td>
                      <td className="px-2 py-2 sm:px-4">{r.holder ?? "Open"}</td>
                      <td className="px-2 py-2 sm:px-4 text-right tabular-nums">{r.bench.readyNow}</td>
                      <td className="px-2 py-2 sm:px-4 text-right tabular-nums">{r.bench.readyLater}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          </section>
        </>
      ) : (
        <p className="text-sm" data-testid="no-roles">
          No key roles yet.
        </p>
      )}
      <section aria-labelledby="pools-link-heading" className="space-y-2 print:hidden">
        <h2 id="pools-link-heading" className="text-xl font-semibold">
          Talent pools
        </h2>
        <p className="text-sm">
          Developing people for a type of role rather than one job?{" "}
          <Link href="/dashboard/succession/pools" className={linkClass}>
            Open talent pools
          </Link>{" "}
          to see how ready each group is and which are thin.
        </p>
      </section>
      <section aria-labelledby="add-role-heading" className="space-y-4 print:hidden">
        <h2 id="add-role-heading" className="text-xl font-semibold">
          Add a key role
        </h2>
        <RoleForm teams={teams.map((t) => ({ id: t.id, label: t.name }))} people={people.map((p) => ({ id: p.id, label: p.name }))} />
      </section>
    </div>
  );
}
