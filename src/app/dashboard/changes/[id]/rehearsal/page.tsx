import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { getComm } from "@/lib/data/change-comms";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import Link from "next/link";
import { RehearsalForm } from "./rehearsal-form";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/rehearsal">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Rehearse an announcement · ${change.name} · Talentz` : "Rehearse an announcement · Talentz" };
}

export default function RehearsalPage({ params, searchParams }: PageProps<"/dashboard/changes/[id]/rehearsal">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RehearsalView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function RehearsalView({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, ai] = await Promise.all([getChange(db, practitioner.orgId, id), getAiSettingsView(db, practitioner.orgId)]);
  if (!change) notFound();
  // Opened from a planned message: start with its text, and offer to save it back.
  const { message } = await searchParams;
  const planned = typeof message === "string" && isUuid(message) ? await getComm(db, practitioner.orgId, id, message) : null;

  return (
    <div className="space-y-8 wrap-anywhere">
      <header className="space-y-3">
        {planned ? (
          <BackLink href={`/dashboard/changes/${id}/comms`}>Messages and training</BackLink>
        ) : (
          <BackLink href={`/dashboard/changes/${id}`}>{change.name}</BackLink>
        )}
        <h1 className="text-3xl font-semibold">Rehearse an announcement</h1>
        <p className="max-w-prose text-muted-foreground">
          Paste what you plan to send about {change.name}. Talentz guesses how each group may react, what they may ask and which lines could lose
          them, using your latest readiness results. Edit it and try again before the real thing.
        </p>
        <p className="max-w-prose text-sm text-muted-foreground" data-testid="rehearsal-privacy">
          {ai.hasKey
            ? "Your draft goes to your AI provider. Names on your people list and stakeholder map, names of people who sign in to Talentz here, email addresses and phone numbers are hidden first; nicknames and other people's names may not be, so leave them out. Group results, comments and your stakeholder map are never sent."
            : "No AI is used here: the guesses come from Talentz's built-in rules, and your draft isn't sent to anyone else. An owner can add an AI provider in Settings for guesses written about your exact words."}{" "}
          {planned ? "Nothing on this page is saved unless you save the draft to your plan." : "Nothing on this page is saved, so keep a copy of your draft."}
        </p>
        {planned ? (
          <p className="max-w-prose text-sm" data-testid="rehearsal-planned">
            This is &ldquo;{planned.title}&rdquo; for {planned.audience}. Fill in anything in [square brackets] first. A suggested message can include
            what you recorded under Who is affected, and its topic can come from your overall readiness results.
          </p>
        ) : (
          <p className="max-w-prose text-sm text-muted-foreground">
            To keep drafts here, plan them under{" "}
            <Link
              href={`/dashboard/changes/${id}/comms`}
              className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              messages and training
            </Link>
            .
          </p>
        )}
      </header>
      <RehearsalForm
        key={planned?.id ?? "new"}
        changeId={id}
        aiEnabled={ai.hasKey}
        planned={planned ? { id: planned.id, body: planned.body ?? "" } : undefined}
      />
    </div>
  );
}
