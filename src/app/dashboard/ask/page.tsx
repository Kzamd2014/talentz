import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { askCatalog, examplesFor } from "@/lib/data/ask";
import { AskForm } from "./ask-form";

export const metadata: Metadata = { title: "Ask a question · Talentz" };

export default function AskPage() {
  return (
    <div className="space-y-8 wrap-anywhere">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Ask a question</h1>
        <p className="max-w-prose text-muted-foreground">
          Ask about your surveys and change projects in your own words. Every number in an answer comes from your results, with a link to the
          page it is on.
        </p>
        <p className="max-w-prose text-sm text-muted-foreground" data-testid="ask-privacy">
          Answers use only figures you can already open in Talentz, and groups too small to show stay hidden. Talentz answers about groups,
          never about one person. Questions and answers aren&apos;t saved.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Ask />
      </Suspense>
    </div>
  );
}

async function Ask() {
  const practitioner = await requirePractitioner();
  return <AskForm examples={examplesFor(await askCatalog(getDb(), practitioner.orgId))} />;
}
