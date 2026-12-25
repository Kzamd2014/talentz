import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getPlanRoles } from "@/lib/data/succession";
import { WhatIfView } from "./what-if-view";

export const metadata: Metadata = { title: "Succession what-ifs · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function WhatIfPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <Link href="/dashboard/succession" className={`text-sm ${linkClass}`}>
          Back to succession
        </Link>
        <h1 className="text-3xl font-semibold">Succession what-ifs</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Choose someone to see which key roles would open or lose cover if they left or moved. It only counts what is already in your
          succession plan. Choosing someone says nothing about their plans, and your choice isn&apos;t saved, logged or shown to anyone else.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Plan />
      </Suspense>
    </div>
  );
}

async function Plan() {
  const practitioner = await requirePractitioner();
  const roles = await getPlanRoles(getDb(), practitioner.orgId);
  if (!roles.length) {
    return (
      <p className="text-sm" data-testid="no-roles">
        No key roles yet.{" "}
        <Link href="/dashboard/succession" className={linkClass}>
          Add a key role
        </Link>{" "}
        and name its successors first.
      </p>
    );
  }
  return <WhatIfView roles={roles} />;
}
