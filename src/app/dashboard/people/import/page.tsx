import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { requirePractitioner } from "@/lib/auth/session";
import { ImportFlow } from "./import-flow";

export const metadata: Metadata = { title: "Import people · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function ImportPage() {
  return (
    <div className="space-y-8">
      <Link href="/dashboard/people" className={`text-sm ${linkClass}`}>
        Back to people and teams
      </Link>
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Import people from a file</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Use a CSV export from your HR system with a header row: name and work email, and if you have them, team, job
          title and manager&apos;s email. You&apos;ll match the columns and see every change before anything is saved.
          Importing sends nothing to anyone and never invites anyone to a survey. Importing the same file again changes
          nothing.
        </p>
        <p className="text-sm">
          <a href="/samples/people-sample.csv" download className={linkClass}>
            Download a sample file
          </a>{" "}
          to see the layout.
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
  return <ImportFlow owner={practitioner.role === "owner"} />;
}
