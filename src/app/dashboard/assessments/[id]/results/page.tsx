import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OnThisPage } from "@/components/on-this-page";
import { ScrollTable } from "@/components/scroll-table";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView, getAiThemes } from "@/lib/data/ai";
import { dueWords, progressSummary, progressWords } from "@/lib/plan/progress";
import { getSavedPlan } from "@/lib/data/plan";
import { getAssessment } from "@/lib/data/assessments";
import { getResults } from "@/lib/data/results";
import { get360Results } from "@/lib/data/feedback-results";
import { get360 } from "@/lib/data/feedback";
import { FeedbackResultsView } from "./feedback-results-view";
import { getExploreData } from "@/lib/data/explore";
import { usesPublishedQuestions } from "@/lib/data/question-source";
import { hasReadinessView } from "@/lib/data/readiness";
import { linksView } from "@/lib/report/links";
import { resultsLimits } from "@/lib/report/limits";
import { type Comparison, get360Comparison, getComparison } from "@/lib/data/reruns";
import { planFor360 } from "@/lib/data/feedback-report";
import { isUuid } from "@/lib/ids";
import { enoughForLinks } from "@/lib/privacy/floor";
import { byLargestGap, type CompetencyScore } from "@/lib/scoring/score";
import type { Comment } from "@/lib/data/results";
import type { AiTheme } from "@/lib/ai/write";
import type { Theme } from "@/lib/themes/keywords";
import { AiThemesButton } from "./ai-themes-button";
import { DistributionChart, ScoreChart } from "./charts";
import { ResultsExplorer } from "./explorer";
import { LinksPanel } from "./links-panel";
import { SharePanel } from "./share-panel";
import { listShares } from "@/lib/data/shares";
import { isDemo } from "@/lib/demo";
import { BehindNote, FrozenNote } from "./frozen-note";
import { PrintButton } from "./print-button";
import { ExtraResults } from "@/components/report/extra-results";
import { GapChart } from "@/components/report/gap-chart";
import { SlidesButton } from "@/components/report/slides-button";
import { ScoreDial } from "@/components/report/score-dial";
import { reportSummary } from "@/lib/report/summary";
import { PageSkeleton } from "@/components/page-skeleton";
import { formatGap } from "@/lib/report/gap";

const PRIORITIES = { one: "priority", many: "priorities" };

export const metadata: Metadata = { title: "Results · Talentz" };

export default function ResultsPage({ params }: PageProps<"/dashboard/assessments/[id]/results">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Results params={params} />
    </Suspense>
  );
}

const fmt = (n: number | null) => (n === null ? "–" : n.toFixed(2));
const signed = (n: number) => (n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function Results({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  // The only source of results. It enforces the 5-response floor on the server.
  const [results, kept] = await Promise.all([
    getResults(getDb(), practitioner.orgId, id),
    getAssessment(getDb(), practitioner.orgId, id),
  ]);
  if (results.state === "not-found") {
    // 360s have their own reader with rater-group rules; getResults never returns them.
    const feedback = await get360Results(getDb(), practitioner.orgId, id);
    if (feedback.state === "not-found") notFound();
    const [about, change, plan] = await Promise.all([
      get360(getDb(), practitioner.orgId, id),
      feedback.state === "ready" ? get360Comparison(getDb(), practitioner.orgId, id) : null,
      feedback.state === "ready" ? planFor360(getDb(), practitioner.orgId, id) : null,
    ]);
    return (
      <FeedbackResultsView
        results={feedback}
        assessmentId={id}
        person={{ label: about?.person.label ?? "" }}
        change={change}
        plan={plan ? { href: `/dashboard/plans/${plan.id}`, goals: plan.goals } : null}
      />
    );
  }
  const sharing =
    kept && kept.status !== "draft" && !isDemo() ? (
      <Shares assessmentId={id} orgId={practitioner.orgId} />
    ) : null;

  if (results.state === "locked") {
    const left = results.needed - results.responses;
    return (
      <div className="space-y-6">
        <h1 className="text-3xl font-semibold">Results: {results.name}</h1>
        <section className="max-w-xl space-y-3 rounded-xl border bg-card p-6 shadow-sm" data-testid="results-locked">
          <h2 className="text-xl font-semibold">{results.ongoing && results.frozenAt ? "Not enough answers for results" : `Results unlock at ${results.needed} responses`}</h2>
          {results.ongoing ? (
          <p className="text-sm" data-testid="ongoing-locked">
            {results.frozenAt
              ? "This survey closed before enough people answered."
              : "This survey stays open as people come and go. Results appear after a calendar quarter ends with at least 5 answers in. Talentz doesn't say how many there are so far, because that would show when someone answers."}
          </p>
          ) : (
          <p className="text-sm">
            So far{" "}
            <span className="font-semibold" data-testid="locked-count">
              {plural(results.responses, "person has", "people have")}
            </span>{" "}
            answered. {plural(left, "more response is", "more responses are")} needed.
          </p>
          )}
          <p className="text-sm text-muted-foreground">
            To protect people&apos;s anonymity, Talentz shows no scores, comments or breakdowns until at least{" "}
            {results.needed} people have answered.
          </p>
          <Link
            href={`/dashboard/assessments/${id}`}
            className="inline-block py-1 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            See what to do next
          </Link>
        </section>
        {results.frozenAt ? <FrozenNote frozenAt={results.frozenAt} final={results.ongoing} /> : null}
        {sharing}
      </div>
    );
  }

  const { scores, sectionLabel: label, groups } = results;
  const [plan, comparison, ai, aiThemes, readiness, explore, published] = await Promise.all([
    getSavedPlan(getDb(), practitioner.orgId, id),
    getComparison(getDb(), practitioner.orgId, id),
    getAiSettingsView(getDb(), practitioner.orgId),
    getAiThemes(getDb(), practitioner.orgId, id, results.responses),
    hasReadinessView(getDb(), practitioner.orgId, id),
    getExploreData(getDb(), practitioner.orgId, id, results),
    usesPublishedQuestions(getDb(), practitioner.orgId, id),
  ]);
  const comps = scores.competencies.filter((c) => c.items.length > 0);
  const gaps = byLargestGap(comps);
  const shownGroups = groups.filter((g) => g.shown);
  const hiddenGroups = groups.filter((g) => !g.shown);
  const itemText = new Map(results.items.map((i) => [i.id, i.text]));
  const comparisonRound = comparison.state === "ready" ? comparison.round : null;
  const summary = reportSummary({
    responses: results.responses,
    overall: scores.overall.mean,
    competencies: comps,
    label,
    change: comparison.state === "ready" ? { by: comparison.overall.change, round: comparison.round } : null,
  });

  const linked = results.links?.length ? linksView(results.links, comps) : null;
  // The sections below, in order, without those this survey doesn't have.
  const sections = [
    explore.state === "ready" && { id: "explore-results", label: "Explore results" },
    { id: "scores-heading", label: `Scores by ${label}` },
    !!results.extras?.length && { id: "extras-heading", label: "Recommend and choice questions" },
    comparison.state !== "none" && { id: "change-heading", label: `Change since round ${comparison.round}` },
    { id: "gaps-heading", label: "Gap analysis" },
    !!linked && { id: "links-heading", label: `What moves with ${linked.outcome.name}` },
    { id: "themes-heading", label: "Comment themes" },
    { id: "statements-heading", label: "Scores by statement" },
    { id: "groups-heading", label: "Groups" },
    { id: "plan-heading", label: "Action plan" },
    !!sharing && { id: "share-results", label: "Share with leaders" },
  ].filter((s) => s !== false);

  return (
    <div className="space-y-10 [&_:is(h2,#explore-results,#share-results)]:scroll-mt-8">
      {readiness ? (
        <p className="mb-6 text-sm text-muted-foreground print:hidden" data-testid="tab-purpose">
          The full report: every score, gap, comment theme and group. For where the team stands on the change, and how
          that moved between rounds, see the Readiness tab.
        </p>
      ) : null}
      <header className="print-keep rounded-2xl bg-ink px-6 py-7 text-white sm:px-9 sm:py-9 print:rounded-none print:border-t-4 print:border-brass print:bg-white print:px-0 print:text-foreground">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl min-w-0 flex-1 basis-60 space-y-3 sm:basis-0">
            <p className="text-sm text-[#c3b6e0] print:text-muted-foreground">
              <span data-testid="report-org">{practitioner.orgName}</span>
              {comparisonRound ? `, round ${comparisonRound + 1}` : null}
            </p>
            <h1 className="text-3xl leading-tight font-medium sm:text-4xl">{results.name}</h1>
            <p className="leading-relaxed text-[#ddd3ef] sm:text-lg print:text-foreground" data-testid="report-summary">
              {summary.map((part, n) =>
                part.strong ? (
                  <strong key={n} className="font-semibold text-white print:text-foreground">
                    {part.text}
                  </strong>
                ) : (
                  <span key={n}>{part.text}</span>
                ),
              )}
            </p>
          </div>
          <div className="flex flex-col items-end gap-4 max-sm:w-full max-sm:flex-row max-sm:flex-wrap max-sm:items-center max-sm:justify-between">
            {scores.overall.mean !== null ? <ScoreDial score={scores.overall.mean} className="size-36 sm:size-44" /> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <SlidesButton kind="results" id={id} />
              <PrintButton />
            </div>
          </div>
        </div>
      </header>
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Scores are averages on a 1 to 5 scale, where 5 is &ldquo;Strongly agree&rdquo;. &ldquo;Don&apos;t know&rdquo;
          answers are left out of scores.
        </p>
        <p id="slides-note" className="text-sm text-muted-foreground print:hidden">
          The slides open in PowerPoint, with charts you can edit. They show what leaders see through a share link,
          so they leave out comments and the scores for single statements. The action plan goes in as you last saved it, so check it first.
        </p>
        <p className="text-sm text-muted-foreground" data-testid="results-limits">
          {resultsLimits(published)}
        </p>
        {results.frozenAt ? <FrozenNote frozenAt={results.frozenAt} final={results.ongoing} /> : null}
        {results.ongoing ? (
          <p className="text-sm text-muted-foreground" data-testid="ongoing-note">
            {results.frozenAt
              ? "Answers were added in batches of 5 or more. If fewer than 5 came in after the last batch, they are not in these figures and are never shown."
              : "This survey is still open. New answers are added in batches of 5 or more, once the calendar quarter they were given in has ended, so a change here is never about one person."}
          </p>
        ) : null}
        {results.behind ? <BehindNote behind={results.behind} frozen={Boolean(results.frozenAt)} /> : null}
        <p className="text-sm print:hidden">
          <Link
            href={`/dashboard/ask?about=${id}`}
            className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Ask a question about these results
          </Link>
        </p>
      </div>

      <OnThisPage sections={sections} />

      <section aria-labelledby="overview-heading" className="space-y-4">
        <h2 id="overview-heading" className="text-xl font-semibold">
          Overview
        </h2>
        <dl className="grid divide-y rounded-xl border bg-card shadow-sm sm:grid-cols-[1fr_1fr_1.4fr] sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4 sm:px-6 sm:py-5">
            <dt className="text-sm text-muted-foreground">Overall score</dt>
            <dd className="mt-1 font-serif text-4xl font-semibold tabular-nums" data-testid="overall-score">
              {fmt(scores.overall.mean)} <span className="text-base font-normal text-muted-foreground">of 5</span>
            </dd>
          </div>
          <div className="px-5 py-4 sm:px-6 sm:py-5">
            <dt className="text-sm text-muted-foreground">Responses</dt>
            <dd className="mt-1 font-serif text-4xl font-semibold tabular-nums">{results.responses}</dd>
          </div>
          <div className="px-5 py-4 sm:px-6 sm:py-5">
            <dt className="text-sm text-muted-foreground">Largest gap to target</dt>
            <dd className="mt-2 font-serif text-xl font-semibold leading-snug">
              {gaps[0] ? (
                <>
                  {gaps[0].name}{" "}
                  <span className="font-sans text-lg tabular-nums text-brass-foreground">({formatGap(gaps[0].gap!)})</span>
                </>
              ) : (
                <span className="text-base font-normal text-muted-foreground">No targets set</span>
              )}
            </dd>
          </div>
        </dl>
      </section>

      {explore.state === "ready" ? (
        <ResultsExplorer
          label={explore.label}
          views={explore.views}
          hiddenGroups={explore.hiddenGroups}
          rounds={explore.rounds}
          lockedRounds={explore.lockedRounds}
        />
      ) : null}

      <section aria-labelledby="scores-heading" className="space-y-4">
        <h2 id="scores-heading" className="text-xl font-semibold">
          Scores by {label}
        </h2>
        <ScoreChart label={label} rows={comps.map((c) => ({ name: c.name, score: c.mean, target: c.target }))} />
        <DistributionChart
          label={label}
          rows={comps.map((c) => ({ name: c.name, counts: [...c.distribution], dontKnow: c.dontKnow }))}
          responses={results.responses}
        />
      </section>

      {results.extras?.length ? (
        <ExtraResults
          extras={results.extras}
          responses={results.responses}
          before={comparison.state === "ready" && comparison.recommend ? { round: comparison.round, scores: comparison.recommend } : undefined}
        />
      ) : null}

      <ChangeSinceLastRound comparison={comparison} label={label} />

      <section aria-labelledby="gaps-heading" className="space-y-4">
        <h2 id="gaps-heading" className="text-xl font-semibold">
          Gap analysis
        </h2>
        {gaps.length ? (
          <>
            <p className="text-sm text-muted-foreground">
              Gap is how far each score is from its target, largest shortfall first. −0.50 means half a point below target, and +0.50 half a point above it.
            </p>
            <div className="print-keep rounded-xl border bg-card p-5 shadow-sm sm:p-6">
              <GapChart
                rows={gaps.map((c) => ({ name: c.name, score: c.mean!, target: c.target! }))}
              />
            </div>
            <ScrollTable label="Table of gaps" className="rounded-xl border bg-card shadow-sm">
              <table className="w-full text-sm" data-testid="gap-table">
                <caption className="sr-only">Gap analysis, largest gap first</caption>
                <thead>
                  <tr className="border-b bg-secondary/60 text-left">
                    <th scope="col" className="px-4 py-2 font-medium">
                      {label[0].toUpperCase() + label.slice(1)}
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Target
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Score
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      Gap to target
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {gaps.map((c) => (
                    <tr key={c.competencyId} className="border-b last:border-0">
                      <th scope="row" className="px-4 py-2 text-left font-normal">
                        {c.name}
                      </th>
                      <td className="px-4 py-2 text-right tabular-nums">{fmt(c.target)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{fmt(c.mean)}</td>
                      <td className="px-4 py-2 text-right font-medium tabular-nums">{formatGap(c.gap!)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No target levels were set for this assessment, so there are no gaps to show. Targets are set per {label} in
            the builder before the assessment opens.
          </p>
        )}
      </section>

      {results.links?.length ? (
        <LinksPanel links={results.links} sections={comps} label={label} />
      ) : results.links === undefined && enoughForLinks(results.responses) && comps.length > 1 ? (
        <p className="text-sm text-muted-foreground print:hidden" data-testid="links-older">
          Which {label === "competency" ? "competencies" : `${label}s`} move together isn&apos;t shown, because these results were worked out before Talentz could do it. The
          next round of this survey will show it.
        </p>
      ) : null}

      <CommentThemes
        themes={results.themes}
        aiThemes={aiThemes}
        comments={results.comments}
        byLanguage={Boolean(results.commentsByLanguage)}
        commentsDeletedAt={kept?.commentsDeletedAt ?? null}
        aiButton={
          ai.hasKey && !results.ongoing && results.comments.length > 0 && !kept?.invitesDeletedAt ? (
            <AiThemesButton assessmentId={id} hasAiThemes={!!aiThemes} />
          ) : null
        }
      />

      <section aria-labelledby="statements-heading" className="space-y-4">
        <h2 id="statements-heading" className="text-xl font-semibold">
          Scores by statement
        </h2>
        {comps.map((c) => (
          <StatementTable key={c.competencyId} competency={c} itemText={itemText} />
        ))}
      </section>

      <section aria-labelledby="groups-heading" className="space-y-4">
        <h2 id="groups-heading" className="text-xl font-semibold">
          Groups
        </h2>
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody was given a group, so there are no group breakdowns.</p>
        ) : null}
        {shownGroups.length ? (
          <ScrollTable label="Scores by group" className="rounded-xl border bg-card shadow-sm">
            <table className="w-full text-sm" data-testid="group-table">
              <caption className="sr-only">Score by {label} for each group</caption>
              <thead>
                <tr className="border-b bg-secondary/60 text-left">
                  <th scope="col" className="px-4 py-2 font-medium">
                    {label[0].toUpperCase() + label.slice(1)}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Everyone
                  </th>
                  {shownGroups.map((g) => (
                    <th key={g.name} scope="col" className="px-4 py-2 text-right font-medium">
                      {g.name}
                      {g.shown ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {plural(g.scores.responses, "response", "responses")}
                        </span>
                      ) : null}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comps.map((c) => (
                  <tr key={c.competencyId} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      {c.name}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{fmt(c.mean)}</td>
                    {shownGroups.map((g) => (
                      <td key={g.name} className="px-4 py-2 text-right tabular-nums">
                        {g.shown
                          ? fmt(g.scores.competencies.find((x) => x.competencyId === c.competencyId)?.mean ?? null)
                          : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        ) : null}
        {hiddenGroups.length ? (
          <p className="text-sm text-muted-foreground" data-testid="hidden-groups">
            Hidden to protect anonymity: {hiddenGroups.map((g) => g.name).join(", ")}. A group is shown only when at
            least 5 people in it answered, and when showing it wouldn&apos;t let someone work out the answers of a
            smaller group.
          </p>
        ) : null}
      </section>

      <section
        aria-labelledby="plan-heading"
        className={plan && plan.content.items.length ? "space-y-4" : "space-y-4 print:hidden"}
      >
        <h2 id="plan-heading" className="text-xl font-semibold">
          Action plan
        </h2>
        {plan && plan.content.items.length ? (
          <>
          {progressSummary(plan.content.items, plan.progress, PRIORITIES) ? (
            <p className="text-sm text-muted-foreground" data-testid="plan-progress">
              {progressSummary(plan.content.items, plan.progress, PRIORITIES)}.
            </p>
          ) : null}
          <ol className="space-y-3" data-testid="report-plan">
            {plan.content.items.map((item, n) => (
              <li key={n} className="print-keep rounded-xl border bg-card p-4 shadow-sm">
                <p className="font-medium">
                  {n + 1}. {item.title}
                </p>
                {item.detail ? <p className="mt-1 text-sm whitespace-pre-line">{item.detail}</p> : null}
                {item.owner || item.due || progressWords(plan.progress[item.id ?? ""]) ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {[item.owner ? `Who: ${item.owner}` : "", item.due ? `By when: ${dueWords(item.due)}` : "", progressWords(plan.progress[item.id ?? ""])]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            No action plan saved yet.{" "}
            <Link href={`/dashboard/assessments/${id}/plan`} className="underline underline-offset-4">
              Draft one from these results
            </Link>
            .
          </p>
        )}
      </section>
      {sharing ? <div id="share-results">{sharing}</div> : null}
    </div>
  );
}

/** Share links for this report. The caller has checked the practitioner and the assessment. */
async function Shares({ assessmentId, orgId }: { assessmentId: string; orgId: string }) {
  const shares = await listShares(getDb(), orgId, assessmentId);
  return (
    <SharePanel
      assessmentId={assessmentId}
      now={new Date().toISOString()}
      shares={shares.map((s) => ({
        id: s.id,
        label: s.label,
        expiresAt: s.expiresAt.toISOString(),
        turnedOffAt: s.turnedOffAt?.toISOString() ?? null,
        lastOpenedAt: s.lastOpenedAt?.toISOString() ?? null,
      }))}
    />
  );
}

function StatementTable({ competency: c, itemText }: { competency: CompetencyScore; itemText: Map<string, string> }) {
  return (
    <ScrollTable label={c.name} className="rounded-xl border bg-card shadow-sm">
      <table className="w-full text-sm">
        <caption className="px-4 pt-3 text-left font-medium">{c.name}</caption>
        <thead>
          <tr className="border-b bg-secondary/60 text-left">
            <th scope="col" className="px-4 py-2 font-medium">
              Statement
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              Score
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              Answers
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              Don&apos;t know
            </th>
          </tr>
        </thead>
        <tbody>
          {c.items.map((i) => (
            <tr key={i.itemId} className="border-b last:border-0">
              <th scope="row" className="px-4 py-2 text-left font-normal">
                {itemText.get(i.itemId)}
              </th>
              {i.suppressed ? (
                <td colSpan={2} className="px-4 py-2 text-right text-muted-foreground">
                  Too few answers to show
                </td>
              ) : (
                <>
                  <td className="px-4 py-2 text-right tabular-nums">{fmt(i.mean)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{i.rated}</td>
                </>
              )}
              <td className="px-4 py-2 text-right tabular-nums">{i.dontKnow}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}

function CommentThemes({
  themes,
  aiThemes,
  comments,
  byLanguage,
  commentsDeletedAt,
  aiButton,
}: {
  themes: Theme[];
  aiThemes: AiTheme[] | null;
  comments: Comment[];
  /** Offered in several languages: see commentsByLanguage in results.ts. */
  byLanguage: boolean;
  commentsDeletedAt: Date | null;
  aiButton: React.ReactNode;
}) {
  if (commentsDeletedAt) {
    const total = (aiThemes ?? themes).length;
    return (
      <section aria-labelledby="themes-heading" className="space-y-4">
        <h2 id="themes-heading" className="text-xl font-semibold">
          Comment themes
        </h2>
        <p className="text-sm text-muted-foreground" data-testid="comments-deleted">
          The comments themselves were deleted on{" "}
          {commentsDeletedAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}, as set under How
          long data is kept in Settings. {total ? "The themes and how many comments fell under each are kept." : ""}
        </p>
        {total ? (
          <ul className="grid gap-4 md:grid-cols-2" data-testid="theme-list">
            {(aiThemes ?? themes).map((t) => (
              <li key={t.name} className="print-keep flex items-baseline justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm">
                <h3 className="font-semibold">{t.name}</h3>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{plural(t.count, "comment", "comments")}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    );
  }
  const questions = [...new Set(comments.map((c) => c.question))];
  return (
    <section aria-labelledby="themes-heading" className="space-y-4">
      <h2 id="themes-heading" className="text-xl font-semibold">
        Comment themes
      </h2>
      {byLanguage ? (
        <p className="max-w-2xl text-sm text-muted-foreground" data-testid="comments-by-language">
          This survey was offered in more than one language. Comments in a language are included only when at least 5
          people wrote in it, so that a comment&apos;s language doesn&apos;t point to its writer. Ones whose language isn&apos;t
          clear are left out too. Scores include everyone.
        </p>
      ) : null}
      {themes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{byLanguage ? "No comments to show." : "Nobody left a comment."}</p>
      ) : (
        <>
          {aiThemes ? (
            <p className="text-sm text-muted-foreground" data-testid="themes-source">
              {plural(comments.length, "comment", "comments")}, grouped and summarized by AI. Names and contact details
              were removed before the comments were sent. Quotes are people&apos;s own words. A comment can fall under
              more than one theme. Comments are never broken down by group.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="themes-source">
              {plural(comments.length, "comment", "comments")}, grouped by the words they use. A comment can fall under
              more than one theme. Comments are never broken down by group.
            </p>
          )}
          {aiButton}
          {aiThemes ? (
            <ul className="grid gap-4 md:grid-cols-2" data-testid="ai-theme-list">
              {aiThemes.map((t) => (
                <li key={t.name} className="print-keep md:last:odd:col-span-2 space-y-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-semibold">{t.name}</h3>
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      {plural(t.count, "comment", "comments")}
                    </span>
                  </div>
                  {t.summary ? <p className="text-sm">{t.summary}</p> : null}
                  <ul className="space-y-2">
                    {t.quotes.map((q, n) => (
                      <li key={n}>
                        <blockquote dir="auto" className="border-s-2 ps-3 text-sm">&ldquo;{q}&rdquo;</blockquote>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2" data-testid="theme-list">
              {themes.map((t) => (
                <li key={t.name} className="print-keep md:last:odd:col-span-2 space-y-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-semibold">{t.name}</h3>
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      {plural(t.count, "comment", "comments")}
                    </span>
                  </div>
                  {t.keywords.length ? (
                    <p className="text-xs text-muted-foreground">Words: {t.keywords.slice(0, 6).join(", ")}</p>
                  ) : null}
                  <ul className="space-y-2">
                    {t.examples.map((e, n) => (
                      <li key={n}>
                        <blockquote dir="auto" className="border-s-2 ps-3 text-sm">&ldquo;{e.text}&rdquo;</blockquote>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <details className="rounded-xl border bg-card p-4 shadow-sm sm:p-5 print:hidden">
            <summary className="cursor-pointer text-sm font-medium">
              Read all {plural(comments.length, "comment", "comments")}
            </summary>
            <div className="mt-4 space-y-6">
              {questions.map((q) => (
                <div key={q} className="space-y-2">
                  <h3 className="text-sm font-semibold">{q}</h3>
                  <ul className="space-y-2">
                    {comments
                      .filter((c) => c.question === q)
                      .map((c, n) => (
                        <li key={n} dir="auto" className="border-s-2 ps-3 text-sm">
                          {c.text}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function ChangeSinceLastRound({ comparison: c, label }: { comparison: Comparison; label: string }) {
  if (c.state === "none") return null;
  return (
    <section aria-labelledby="change-heading" className="space-y-4">
      <h2 id="change-heading" className="text-xl font-semibold">
        Change since round {c.round}
      </h2>
      {c.state === "withheld" ? (
        <p className="text-sm text-muted-foreground" data-testid="change-withheld">
          Round {c.round} had fewer than 5 responses, so its results are hidden and no comparison can be shown.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Average scores out of 5 in round {c.round} ({plural(c.responses, "response", "responses")}) and now. A
            positive change means the score went up.
          </p>
          <ScrollTable label="Change by area" className="rounded-xl border bg-card shadow-sm">
            <table className="w-full text-sm" data-testid="change-table">
              <caption className="sr-only">Change in score since round {c.round}</caption>
              <thead>
                <tr className="border-b bg-secondary/60 text-left">
                  <th scope="col" className="px-4 py-2 font-medium">
                    {label[0].toUpperCase() + label.slice(1)}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Round {c.round}
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Now
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...c.rows, c.overall].map((r) => (
                  <tr key={r.name} className={r === c.overall ? "border-t-2 font-medium" : "border-b last:border-0"}>
                    <th scope="row" className="px-4 py-2 text-left font-normal">
                      {r === c.overall ? <span className="font-medium">Overall</span> : r.name}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{fmt(r.before)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{fmt(r.after)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {r.change === null ? "–" : r.change === 0 ? "No change" : signed(r.change)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          {c.rows.some((r) => r.before === null) ? (
            <p className="text-sm text-muted-foreground">
              A dash means that {label} wasn&apos;t in round {c.round} under the same name, or had no scores.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
