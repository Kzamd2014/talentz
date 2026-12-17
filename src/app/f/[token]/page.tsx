import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { CenteredCard } from "@/components/centered-card";
import { getDb } from "@/db";
import { getSubjectPage } from "@/lib/data/feedback";
import { firstName, RATER_GROUP_LABELS } from "@/lib/feedback/groups";
import { SuggestRaterForm } from "./suggest-form";

export const metadata: Metadata = {
  title: "Your 360 feedback · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** The person's own 360 page, from their private link. No sign-in. */
export default function FeedbackSubjectPage({ params }: PageProps<"/f/[token]">) {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <Subject params={params} />
    </Suspense>
  );
}

async function Subject({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection();
  const page = await getSubjectPage(getDb(), token);
  if (page.state !== "ok") {
    return (
      <CenteredCard
        title="This link doesn't work"
        description="It may be an old link, or the 360 may have been removed. Ask the person who sent it for a new one."
      />
    );
  }
  const finished = page.status === "closed" || (page.closeAt !== null && page.closeAt <= new Date());
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-8 px-4 py-8 sm:py-12">
      <Wordmark />
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Your 360 feedback, {firstName(page.personName)}</h1>
        <p className="text-muted-foreground">
          {page.orgName} is asking people you work with how you work: your manager, peers, people who report to you and
          others.
        </p>
      </header>

      <section aria-labelledby="how-heading" className="space-y-2 rounded-xl border bg-card p-5 leading-relaxed" data-testid="feedback-notice">
        <h2 id="how-heading" className="font-semibold">
          How it works
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Their answers are anonymous. You&apos;ll see them combined, never one person&apos;s answers.</li>
          <li>
            A group&apos;s results show only when at least 5 people in it answer. Smaller groups are combined, and your
            manager&apos;s answers only count in the overall view.
          </li>
          <li>Comments appear as themes, never word for word.</li>
          <li>Your report is for you and your people team. Your manager sees it only if you choose to share it.</li>
        </ul>
      </section>

      {finished ? (
        <p data-testid="feedback-closed">This 360 has closed. Your people team will let you know when your report is ready.</p>
      ) : (
        <section aria-labelledby="suggest-heading" className="space-y-3">
          <h2 id="suggest-heading" className="text-xl font-semibold">
            Suggest people to ask
          </h2>
          <p className="text-sm text-muted-foreground">
            Your people team decides who is asked. You won&apos;t see who they chose or who has answered.
          </p>
          <SuggestRaterForm token={token} groups={Object.entries(RATER_GROUP_LABELS).map(([value, label]) => ({ value, label }))} />
          {page.suggestions.length ? (
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">You suggested</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="my-suggestions">
                {page.suggestions.map((s) => (
                  <li key={s.email}>
                    {s.email} <span className="text-muted-foreground">· {RATER_GROUP_LABELS[s.group]}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      )}
    </main>
  );
}
