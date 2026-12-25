import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { requirePractitioner } from "@/lib/auth/session";
import { PackImport } from "./pack-import";

export const metadata: Metadata = { title: "Add templates from a file · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function ImportTemplatesPage() {
  return (
    <div className="space-y-8">
      <Link href="/dashboard/templates" className={`text-sm ${linkClass}`}>
        Back to templates
      </Link>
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
