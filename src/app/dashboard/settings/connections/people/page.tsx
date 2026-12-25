import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getConnection } from "@/lib/data/directory";
import { isDemo } from "@/lib/demo";
import { DIRECTORY_LABELS } from "@/lib/directory/providers";
import { DirectoryFlow } from "./directory-flow";

export const metadata: Metadata = { title: "Bring in people · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function DirectoryPeoplePage() {
  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/dashboard/settings/connections" className={linkClass}>
          <span aria-hidden="true">← </span>Connections
        </Link>
      </p>
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Bring in people from your staff directory</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Choose departments, check what would change, then apply it. Nothing changes until you press Apply. Nobody is
          emailed or invited to a survey, and nobody is ever removed unless you tick them.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Flow />
      </Suspense>
    </div>
  );
}

async function Flow() {
  const practitioner = await requirePractitioner();
  if (isDemo()) return <p className="text-sm">Connecting a staff directory is turned off in the demo.</p>;
  if (practitioner.role !== "owner") return <p className="text-sm">Only an owner can bring in people from your staff directory.</p>;
  const connection = await getConnection(getDb(), practitioner.orgId);
  if (!connection) {
    return (
      <p className="text-sm" data-testid="directory-none">
        No staff directory is connected yet. Connect one from{" "}
        <Link href="/dashboard/settings/connections" className={linkClass}>
          Connections
        </Link>
        .
      </p>
    );
  }
  return (
    <>
      <p className="text-sm">
        Connected to <strong className="font-medium">{DIRECTORY_LABELS[connection.provider]}</strong>.
      </p>
      <DirectoryFlow />
    </>
  );
}
