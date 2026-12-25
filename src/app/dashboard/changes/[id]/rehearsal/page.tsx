import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { RehearsalForm } from "./rehearsal-form";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/rehearsal">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Rehearse an announcement · ${change.name} · Talentz` : "Rehearse an announcement · Talentz" };
}

export default function RehearsalPage({ params }: PageProps<"/dashboard/changes/[id]/rehearsal">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RehearsalView params={params} />
    </Suspense>
  );
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

async function RehearsalView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, ai] = await Promise.all([getChange(db, practitioner.orgId, id), getAiSettingsView(db, practitioner.orgId)]);
  if (!change) notFound();

  return (
    <div className="space-y-8 wrap-anywhere">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/dashboard" className={linkClass}>
            Dashboard
          </Link>{" "}
          /{" "}
          <Link href={`/dashboard/changes/${id}`} className={linkClass}>
            {change.name}
          </Link>{" "}
          / Rehearsal
        </p>
        <h1 className="text-3xl font-semibold">Rehearse an announcement</h1>
        <p className="max-w-prose text-muted-foreground">
          Paste what you plan to send about {change.name}. Talentz guesses how each group may react, what they may ask and which lines could lose
          them, using your latest readiness results. Edit it and try again before the real thing.
        </p>
        <p className="max-w-prose text-sm text-muted-foreground" data-testid="rehearsal-privacy">
          {ai.hasKey
            ? "Your draft goes to your AI provider. Names on your people list and stakeholder map, names of people who sign in to Talentz here, email addresses and phone numbers are hidden first; nicknames and other people's names may not be, so leave them out. Group results, comments and your stakeholder map are never sent."
            : "No AI is used here: the guesses come from Talentz's built-in rules, and your draft isn't sent to anyone else. An owner can add an AI provider in Settings for guesses written about your exact words."}{" "}
          Nothing on this page is saved, so keep a copy of your draft.
        </p>
      </header>
      <RehearsalForm changeId={id} aiEnabled={ai.hasKey} />
    </div>
  );
}
