import type { FeedbackResults } from "@/lib/data/feedback-results";
import { FeedbackReport } from "@/components/report/feedback-report";
import { FeedbackChange } from "@/components/report/feedback-change";
import type { FeedbackComparison } from "@/lib/data/reruns";
import { buildReport } from "@/lib/feedback/report";
import { AddGoalButton } from "./add-goal-button";
import { PrintButton } from "./print-button";
import { FrozenNote } from "./frozen-note";
import { SummaryDraft } from "./summary-draft";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A 360's results for practitioners: the person's own view beside their raters', by group. */
export function FeedbackResultsView({
  results,
  assessmentId,
  person,
  change = null,
  plan = null,
}: {
  results: Exclude<FeedbackResults, { state: "not-found" }>;
  assessmentId: string;
  person: { label: string };
  /** Change since the last round, for a rerun. */
  change?: FeedbackComparison | null;
  /** The person's open development plan, to record how far goals moved. */
  plan?: { href: string; goals: string[] } | null;
}) {
  if (results.state === "locked") {
    const left = results.needed - results.responses;
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-semibold">Results: {results.name}</h1>
        <section className="max-w-xl space-y-3 rounded-xl border bg-card p-6 shadow-sm" data-testid="results-locked">
          <h2 className="text-xl font-semibold">
            {results.open && results.responses >= results.needed ? "Results show when the 360 closes" : "Not enough responses yet"}
          </h2>
          <p className="text-sm">
            So far{" "}
            <span className="font-semibold" data-testid="locked-count">
              {plural(results.responses, "rater has", "raters have")}
            </span>{" "}
            answered. {left > 0 ? `${plural(left, "more response is", "more responses are")} needed.` : null}
          </p>
          <p className="text-sm text-muted-foreground">
            To keep raters anonymous, nothing is shown until the 360 has closed with at least {results.needed} people&apos;s
            answers, so figures never move with one person&apos;s answers. The person&apos;s own ratings wait until then
            too.
          </p>
        </section>
        {results.frozenAt ? <FrozenNote frozenAt={results.frozenAt} /> : null}
      </div>
    );
  }

  const report = buildReport(results);
  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">360 feedback for {person.label}</h1>
          <PrintButton />
        </div>
        <p className="text-muted-foreground" data-testid="feedback-results-summary">
          {plural(results.responses, "rater", "raters")} answered.{" "}
          {results.self ? "Their own ratings are shown beside the raters'." : "They haven't rated themselves."} This is the
          report {person.label} sees on their own page.
        </p>
        {results.frozenAt ? <FrozenNote frozenAt={results.frozenAt} /> : null}
      </header>
      <SummaryDraft assessmentId={assessmentId} />
      <FeedbackReport
        results={results}
        report={report}
        name={person.label}
        showCounts
        goalAction={(competencyId, name) => <AddGoalButton assessmentId={assessmentId} competencyId={competencyId} name={name} />}
      />
      {change && change.state !== "none" ? <FeedbackChange comparison={change} plan={plan} /> : null}
    </div>
  );
}
