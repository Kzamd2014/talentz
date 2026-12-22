import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { CenteredCard } from "@/components/centered-card";
import { ImpactView } from "@/components/impact/impact-view";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { getSharedImpact } from "@/lib/data/impact-share";
import { HIDDEN_NOTE } from "@/lib/impact/wording";

export const metadata: Metadata = {
  title: "Impact over time · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Impact figures a practitioner shared with leaders. No sign-in: the private
 * link is the key. Everything on it is the snapshot saved when the link was
 * made (getSharedImpact), never live figures, and nothing links back to the
 * dashboard.
 */
export default function SharedImpactPage({ params }: PageProps<"/i/[token]">) {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <SharedImpact params={params} />
    </Suspense>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" });

async function SharedImpact({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // At request time: the expiry and whether the link was turned off can change.
  await connection();
  const shared = await getSharedImpact(getDb(), token);
  if (shared.state === "unavailable") {
    return (
      <CenteredCard
        title="This link isn't available"
        description="It may have expired or been turned off. Ask the person who shared it for a new link."
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-10 px-4 py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground print:hidden">
        <Wordmark />
        <p>This was shared with you to read. The link works until {day(shared.expiresAt)}.</p>
      </div>
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">{shared.orgName}</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold">Impact over time</h1>
          <PrintPageButton label="Print or save as PDF" />
        </div>
        <p className="max-w-prose text-muted-foreground" data-testid="shared-impact-as-of">
          Figures as of {day(shared.sharedAt)}. Showing: {shared.filterText}.
        </p>
      </header>
      {shared.hidden > 0 ? <p className="max-w-prose text-sm text-muted-foreground">{HIDDEN_NOTE}</p> : null}
      <ImpactView series={shared.series} links={false} />
      <p className="border-t pt-6 text-sm text-muted-foreground">
        Answers are anonymous. Talentz shows nothing for fewer than 5 people, never shows a group small enough to single anyone out,
        and never shows comments or names.
      </p>
    </main>
  );
}
