import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CenteredCard } from "@/components/centered-card";
import { getDb } from "@/db";
import { getDraftAnswers, getSurveySections, lookUpLink } from "@/lib/data/survey";
import { SurveyForm } from "./survey-form";

export const metadata: Metadata = {
  title: "Your views · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** The page a respondent reaches from their private link. No sign-in. */
export default function SurveyPage({ params }: PageProps<"/s/[token]">) {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <Survey params={params} />
    </Suspense>
  );
}

async function Survey({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Always render at request time: whether a link works depends on the current time.
  await connection();
  const link = await lookUpLink(getDb(), token);

  // Messages for links that can't be used say nothing about the survey itself.
  if (link.state === "invalid") {
    return (
      <CenteredCard
        title="This link doesn't work"
        description="Check that you copied the whole link from your email. If it still doesn't work, ask the person who sent it for a new one."
      />
    );
  }
  if (link.state === "closed") {
    return <CenteredCard title="This survey is closed" description="It's no longer taking answers. Thank you for your interest." />;
  }
  if (link.state === "used") {
    return <CenteredCard title="You've already answered" description="Thank you. Your answers have been saved, and there's nothing more to do." />;
  }

  const db = getDb();
  const [sections, initial] = await Promise.all([getSurveySections(db, link.assessmentId), getDraftAnswers(db, link.inviteId)]);
  const hasProgress = Object.keys(initial).length > 0;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:py-12">
      <header className="mb-8 space-y-3">
        <p className="text-sm text-muted-foreground">{link.orgName} would like your views.</p>
        <h1 className="text-2xl font-semibold tracking-tight">{link.assessmentName}</h1>
        <p className="text-sm">
          For each statement, choose how much you agree. Your answers are combined with everyone else&apos;s. Results
          are only shown when at least 5 people have answered, and nobody can see which answers are yours.
        </p>
        {hasProgress ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm" data-testid="welcome-back">
            Welcome back. Your earlier answers are filled in below.
          </p>
        ) : null}
      </header>
      <SurveyForm token={token} sections={sections} initial={initial} />
    </main>
  );
}
