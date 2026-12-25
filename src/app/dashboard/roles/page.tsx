import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listRoleProfiles } from "@/lib/data/role-profiles";
import { EXAMPLE_PROFILES } from "@/lib/roles/examples";
import { byFamily } from "@/lib/roles/profiles";
import { AddExamples } from "./role-forms";

export const metadata: Metadata = { title: "Roles and career paths · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function RolesPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Roles and career paths</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Write down what each role asks for, as competencies with a level, and which roles it can lead to. Role profiles describe jobs, not
          people. Only practitioners and owners see them here.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Roles />
      </Suspense>
    </div>
  );
}

async function Roles() {
  const practitioner = await requirePractitioner();
  const roles = await listRoleProfiles(getDb(), practitioner.orgId);
  const add = (
    <Button asChild>
      <Link href="/dashboard/roles/new">Add a role</Link>
    </Button>
  );
  if (!roles.length) {
    return (
      <div className="max-w-2xl space-y-5 rounded-xl border bg-card p-6 shadow-sm" data-testid="no-role-profiles">
        <h2 className="text-xl font-semibold">No roles yet</h2>
        <p className="text-sm">Write your first role, or start from a few examples for operations and sales and change them to fit. You can delete any of them.</p>
        <div className="flex flex-wrap items-start gap-3">
          {add}
          <AddExamples count={EXAMPLE_PROFILES.length} />
        </div>
        <p className="text-sm">
          Already have them in a spreadsheet?{" "}
          <Link href="/dashboard/roles/import" className={linkClass}>
            Import roles from a file
          </Link>
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        {add}
        {roles.length > 1 ? (
          <Button asChild variant="outline">
            <Link href="/dashboard/roles/compare">Compare two roles</Link>
          </Button>
        ) : null}
        <PrintPageButton />
      </div>
      <p className="text-sm print:hidden">
        <Link href="/dashboard/roles/import" className={linkClass}>
          Import roles from a file
        </Link>{" "}
        or{" "}
        <a href="/dashboard/roles/file" download className={linkClass}>
          download all of them
        </a>{" "}
        for a spreadsheet.
      </p>
      <h2 id="families-heading" tabIndex={-1} className="sr-only">
        Roles by job family
      </h2>
      {byFamily(roles).map((group, n) => (
        <section key={group.family} aria-labelledby={`family-${n}`} className="space-y-3">
          <h3 id={`family-${n}`} className="text-xl font-semibold">
            {group.family}
          </h3>
          <ul className="grid gap-4 lg:grid-cols-2" aria-labelledby={`family-${n}`}>
            {group.roles.map((r) => (
              <li key={r.id} className="space-y-2 rounded-xl border bg-card p-5 shadow-sm" data-testid="role-card">
                <h4 className="font-semibold">
                  <Link href={`/dashboard/roles/${r.id}`} className={linkClass}>
                    {r.title}
                  </Link>
                </h4>
                {r.summary ? <p className="text-sm text-muted-foreground">{r.summary}</p> : null}
                <p className="text-sm">
                  {r.competencies} {r.competencies === 1 ? "competency" : "competencies"}.{" "}
                  {r.next.length ? <>Can lead to {r.next.map((s) => s.title).join(", ")}.</> : "No next role set."}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
