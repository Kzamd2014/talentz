import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { requirePractitioner } from "@/lib/auth/session";
import { RoleImportFlow } from "./role-import-flow";

export const metadata: Metadata = { title: "Import roles · Talentz" };

export default function ImportRolesPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <header className="space-y-3">
        <BackLink href="/dashboard/roles">Roles and career paths</BackLink>
        <h1 className="text-3xl font-semibold">Import roles from a file</h1>
        <p className="text-sm text-muted-foreground">
          Bring in roles you keep in a spreadsheet. You see what would be added before anything is saved, and roles you already have are never
          changed. Import only wording you may use: published competency models often need a license.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Flow />
      </Suspense>
    </div>
  );
}

async function Flow() {
  await requirePractitioner();
  return <RoleImportFlow />;
}
