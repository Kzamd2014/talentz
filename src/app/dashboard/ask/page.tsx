import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import type { Source } from "@/lib/ask/question";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { askCatalog, examplesFor, sourceFor } from "@/lib/data/ask";
import { isPseudonymous } from "@/lib/data/pseudonyms";
import { AskEverything, AskForm } from "./ask-form";

export const metadata: Metadata = { title: "Ask a question · Talentz" };

export default function AskPage({ searchParams }: PageProps<"/dashboard/ask">) {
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
          never about one person. Talentz doesn&apos;t save questions or answers.
        </p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Ask searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Reruns usually share the survey's name, so say which round this is. */
const roundName = (round: Source["rounds"][number], about: Source) =>
  round.label ? `${round.label} round` : round.name !== about.title ? round.name : `round ${about.rounds.indexOf(round) + 1}`;

async function Ask({ searchParams }: Pick<PageProps<"/dashboard/ask">, "searchParams">) {
  const practitioner = await requirePractitioner();
  const { about: id } = await searchParams;
  const db = getDb();
  const [catalog, ai, pseudonymous] = await Promise.all([
    askCatalog(db, practitioner.orgId),
    getAiSettingsView(db, practitioner.orgId),
    isPseudonymous(db, practitioner.orgId),
  ]);
  const about = sourceFor(catalog, id);
  const round = about?.rounds.find((r) => r.id === id && about.rounds.length > 1);
  return (
    <div className="space-y-8">
      {about ? (
        <p className="max-w-prose rounded-xl border bg-secondary p-4 text-sm" data-testid="ask-about">
          Asking about <strong>{about.title}</strong>
          {round ? `, ${roundName(round, about)}` : ""}. Name another survey or change in your question to ask about
          it, or{" "}
          <AskEverything />
          .
        </p>
      ) : null}
      <p className="max-w-prose text-sm text-muted-foreground" data-testid="ask-ai">
        {ai.hasKey && pseudonymous
          ? "No AI is used here while names are shown as codes: Talentz reads your question with its own rules, and it isn't sent to anyone else."
          : ai.hasKey
          ? "Talentz reads your question with its own rules first. If they can't read all of it, your question and the names of your surveys, change projects, areas and groups go to your AI provider, which only picks what to look up and may keep what it receives under its own terms. Names from your people list and stakeholder maps are hidden first, but other names and unusual spellings may not be, so leave people out of your question. Talentz never adds scores, comments or response counts, and the AI writes none of the answer."
          : "No AI is used here: Talentz reads your question with its own rules, and it isn't sent to anyone else. An owner can add an AI provider in Settings to understand more ways of asking."}
      </p>
      {/* A new form for each subject, so answers about one don't stay under another. */}
      <AskForm key={about ? String(id) : "all"} examples={examplesFor(catalog, about)} about={about ? String(id) : null} />
    </div>
  );
}
