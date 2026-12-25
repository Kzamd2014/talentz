import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { CenteredCard } from "@/components/centered-card";
import { getDb } from "@/db";
import { en, type RespondentWords } from "@/lib/i18n/respondent/en";
import { FeedbackChange } from "@/components/report/feedback-change";
import { getSelfRating, getSubjectPage, selfSections } from "@/lib/data/feedback";
import { firstName, RATER_GROUP_LABELS } from "@/lib/feedback/groups";
import { SurveyForm } from "@/app/s/[token]/survey-form";
import { saveSelfRatingAction, submitSelfRatingAction } from "./actions";
import { SuggestRaterForm } from "./suggest-form";
import { AddGoalFromLink, ShareReport } from "./report-controls";
import { FeedbackReport } from "@/components/report/feedback-report";
import { getSubjectReport } from "@/lib/data/feedback-report";

/** The survey form's words, with changes for the person rating themselves. */
const SELF_WORDS: RespondentWords = {
  ...en,
  submit: "Send my ratings",
  thanksTitle: "Thank you, your ratings have been sent",
  thanksText:
    "Your report shows them next to everyone else's answers. You can change them until the 360 closes by opening this link again.",
  savedManual: "Saved. Open this link again any time to carry on.",
};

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
  const rating = page.status === "open" && !finished;
  const [sections, initial] = rating
    ? await Promise.all([selfSections(getDb(), page.assessmentId, page.personName), getSelfRating(getDb(), page.assessmentId)])
    : [[], {}];
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-4 py-8 sm:py-12">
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
        <YourReport token={token} />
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

      {rating && sections.length ? (
        <section aria-labelledby="self-heading" className="space-y-4" data-testid="self-rating">
          <div className="space-y-2">
            <h2 id="self-heading" className="text-xl font-semibold">
              Rate yourself
            </h2>
            <p className="text-sm text-muted-foreground">
              Rate yourself on the same statements as everyone else. Your ratings are kept apart from theirs, never
              counted in their results, and shown next to them in your report.
            </p>
            {page.selfRatedAt ? (
              <p className="rounded-lg border border-brass/40 bg-card px-4 py-2.5 text-sm" data-testid="self-rated">
                You&apos;ve sent your ratings. You can change them and send them again until the 360 closes.
              </p>
            ) : null}
          </div>
          <SurveyForm
            token=""
            sections={sections}
            initial={initial}
            words={SELF_WORDS}
            actions={{ save: saveSelfRatingAction.bind(null, token), submit: submitSelfRatingAction.bind(null, token) }}
          />
        </section>
      ) : null}
      {page.status === "draft" && !finished ? (
        <p className="text-sm text-muted-foreground" data-testid="self-rating-later">
          Once the 360 starts, you can rate yourself here on the same statements as everyone else.
        </p>
      ) : null}
    </main>
  );
}

/** The person's report, once the 360 has closed with enough answers. */
async function YourReport({ token }: { token: string }) {
  const got = await getSubjectReport(getDb(), token);
  if (got.state !== "ok" || got.results.state !== "ready" || !got.report) {
    return (
      <p data-testid="feedback-closed">
        This 360 has closed. Fewer than 5 people answered, so there is no report: that keeps everyone&apos;s answers
        anonymous.
      </p>
    );
  }
  const results = got.results;
  return (
    <section aria-labelledby="your-report" className="space-y-6" data-testid="your-report">
      <div className="space-y-2">
        <h2 id="your-report" className="text-2xl font-semibold">
          Your report
        </h2>
        <p className="text-muted-foreground">
          {results.responses} people gave you feedback. {results.self ? "Your own ratings are shown beside theirs." : ""}
        </p>
      </div>
      <ShareReport token={token} shared={got.shared} />
      <FeedbackReport
        results={results}
        report={got.report}
        name={got.firstName}
        you
        goalAction={
          got.hasOpenPlan ? (competencyId, name) => <AddGoalFromLink token={token} competencyId={competencyId} name={name} /> : undefined
        }
      />
      {got.change.state !== "none" ? <FeedbackChange comparison={got.change} you /> : null}
      {got.hasOpenPlan ? null : (
        <p className="text-sm text-muted-foreground">
          To turn a gap into a development goal, ask your people team to start a development plan with you.
        </p>
      )}
    </section>
  );
}
