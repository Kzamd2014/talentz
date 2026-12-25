import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getRoleProfile, roleSuggestions } from "@/lib/data/role-profiles";
import { isUuid } from "@/lib/ids";
import { RoleEditor } from "../../role-forms";

export const metadata: Metadata = { title: "Edit a role · Talentz" };

export default function EditRolePage({ params }: PageProps<"/dashboard/roles/[id]/edit">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <EditRole params={params} />
    </Suspense>
  );
}

async function EditRole({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [role, suggestions] = await Promise.all([getRoleProfile(db, practitioner.orgId, id), roleSuggestions(db, practitioner.orgId)]);
  if (!role) notFound();
  return (
    <div className="space-y-6">
      <BackLink href={`/dashboard/roles/${role.id}`}>{role.title}</BackLink>
      <h1 className="text-3xl font-semibold">Edit {role.title}</h1>
      <RoleEditor key={role.version} profileId={role.id} version={role.version} values={role} suggestions={suggestions} />
    </div>
  );
}
