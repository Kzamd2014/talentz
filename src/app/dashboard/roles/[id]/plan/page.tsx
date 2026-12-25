import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPeople } from "@/lib/data/people";
import { getRoleProfile } from "@/lib/data/role-profiles";
import { isUuid } from "@/lib/ids";
import { compareRoles } from "@/lib/roles/compare";
import { LevelGuide } from "../../role-forms";
import { RolePlanForm } from "./role-plan-form";

export const metadata: Metadata = { title: "Development plan from a role · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function RolePlanPage({ params, searchParams }: PageProps<"/dashboard/roles/[id]/plan">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RolePlan params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RolePlan({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, { from: fromId }] = await Promise.all([params, searchParams]);
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [role, from, people] = await Promise.all([
    getRoleProfile(db, practitioner.orgId, id),
    typeof fromId === "string" && isUuid(fromId) && fromId !== id ? getRoleProfile(db, practitioner.orgId, fromId) : null,
    listPeople(db, practitioner.orgId),
  ]);
  if (!role) notFound();
  const rows = compareRoles(from?.competencies ?? [], role.competencies).filter((r) => r.to !== null);
  return (
    <div className="space-y-6">
      {from ? <BackLink href={`/dashboard/roles/compare?from=${from.id}&to=${role.id}`}>Compare two roles</BackLink> : <BackLink href={`/dashboard/roles/${role.id}`}>{role.title}</BackLink>}
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Development plan towards {role.title}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Choose the person and what to work on. Each competency becomes a goal in a new development plan, which you can then edit and add actions
          to. Say where they are now from what you and they know: Talentz doesn&apos;t guess it, and a plan is no promise of the role.
        </p>
      </header>
      {people.length ? (
        <>
          <LevelGuide />
          <RolePlanForm
            roleId={role.id}
            roleTitle={role.title}
            fromTitle={from?.title ?? null}
            version={role.version}
            people={people.map((p) => ({ id: p.id, label: p.teamName ? `${p.name} (${p.teamName})` : p.name }))}
            competencies={rows.map((r) => ({ key: r.key, name: r.name, level: r.to!, from: r.from, suggested: r.difference === "higher" || r.difference === "new", looksLike: r.looksLike }))}
          />
        </>
      ) : (
        <p className="text-sm" data-testid="role-plan-no-people">
          There is no one on your People list yet.{" "}
          <Link href="/dashboard/people" className={linkClass}>
            Add people
          </Link>
        </p>
      )}
    </div>
  );
}
