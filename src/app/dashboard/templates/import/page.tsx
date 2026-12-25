import type { Metadata } from "next";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { requirePractitioner } from "@/lib/auth/session";
import { PackImport } from "./pack-import";

export const metadata: Metadata = { title: "Add templates from a file · Talentz" };

export default function ImportTemplatesPage() {
  return (
    <div className="space-y-8">
      <BackLink href="/dashboard/templates">Templates</BackLink>
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Add templates from a file</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Choose a template file someone shared from Talentz. You&apos;ll read every question before anything is added, and
          nothing is sent to anyone. Talentz doesn&apos;t check who wrote a file or how good its questions are, so use ones
          from people you trust.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Import />
      </Suspense>
    </div>
  );
}

async function Import() {
  await requirePractitioner();
  return <PackImport />;
}
