import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getRoleProfile, roleSuggestions } from "@/lib/data/role-profiles";
import { isUuid } from "@/lib/ids";
import { ROLE_LIMITS } from "@/lib/roles/profiles";
import { RoleEditor } from "../role-forms";

export const metadata: Metadata = { title: "Add a role · Talentz" };

export default function NewRolePage({ searchParams }: PageProps<"/dashboard/roles/new">) {
  return (
    <div className="space-y-6">
      <BackLink href="/dashboard/roles">Roles and career paths</BackLink>
      <h1 className="text-3xl font-semibold">Add a role</h1>
      <Suspense fallback={<PageSkeleton />}>
        <NewRole searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewRole({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { copy, title } = await searchParams;
  const practitioner = await requirePractitioner();
  const db = getDb();
  const [source, suggestions] = await Promise.all([
    typeof copy === "string" && isUuid(copy) ? getRoleProfile(db, practitioner.orgId, copy) : null,
    roleSuggestions(db, practitioner.orgId),
  ]);
  return (
    <div className="space-y-6">
      {source ? (
        <p className="max-w-2xl text-sm" data-testid="copied-from">
          Copied from {source.title}. Give the new role its own title and change what is different. {source.title} stays as it is.
        </p>
      ) : null}
      <RoleEditor
        key={source?.id ?? "new"}
        values={source ? { title: "", family: source.family, summary: source.summary, competencies: source.competencies } : { title: typeof title === "string" ? title.slice(0, ROLE_LIMITS.title) : "", family: "", summary: "", competencies: [] }}
        suggestions={suggestions}
      />
    </div>
  );
}
