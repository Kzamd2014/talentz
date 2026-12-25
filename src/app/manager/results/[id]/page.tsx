import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { usesPublishedQuestions } from "@/lib/data/question-source";
import { resultsLimits } from "@/lib/report/limits";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getTeamResults, type TeamResult } from "@/lib/data/team-results";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "Team results · Talentz" };

const HIDDEN = "Hidden (too few answers)";
const fmt = (n: number | null) => (n === null ? HIDDEN : n.toFixed(2));
const change = (n: number | null) => {
  if (n === null) return HIDDEN;
  const r = Math.round(n * 100) / 100;
  return r > 0 ? `up ${r.toFixed(2)}` : r < 0 ? `down ${(-r).toFixed(2)}` : "no change";
};
/** A gap is target minus score. */
const vsTarget = (gap: number | null) => {
  if (gap === null) return "No target";
  const r = Math.round(gap * 100) / 100;
  return r > 0 ? `${r.toFixed(2)} below` : r < 0 ? `${(-r).toFixed(2)} above` : "On target";
};

export default function TeamResultsPage({ params }: PageProps<"/manager/results/[id]">) {
  return (
    <div className="max-w-4xl space-y-8">
      <BackLink href="/manager">Your teams</BackLink>
      <Suspense fallback={<PageSkeleton />}>
        <Results params={params} />
      </Suspense>
    </div>
  );
}

async function Results({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manager = await requireManager();
  if (!isUuid(id)) notFound();
  const view = await getTeamResults(getDb(), manager.orgId, manager.userId, id);
  if (view.state === "not-found") notFound();
  const published = await usesPublishedQuestions(getDb(), manager.orgId, id);
  return (
    <>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{view.name}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Your teams&apos; results. Comments are never shown, only their main themes, and nothing here says who answered. Scores are
          out of 5. The target is the score your organization is aiming for.
        </p>
      </header>
      {view.state === "not-enough" ? (
        <p className="rounded-lg border bg-muted/40 p-4" data-testid="results-not-enough">
          No results yet. They show once the survey has finished and at least 5 people on a team have answered.
        </p>
      ) : (
        <div className="space-y-6">
          <p className="max-w-2xl text-sm text-muted-foreground" data-testid="results-limits">
            {resultsLimits(published)}
          </p>
          {view.teams.map((t) => (
            <TeamCard key={t.teamId} team={t} surveyId={id} />
          ))}
        </div>
      )}
    </>
  );
}

function TeamCard({ team, surveyId }: { team: TeamResult; surveyId: string }) {
  const headingId = `team-${team.teamId}`;
  return (
    <section aria-labelledby={headingId} className="space-y-4 rounded-xl border bg-card p-5 shadow-sm" data-testid="team-result">
      <h2 id={headingId} className="text-2xl font-semibold">
        {team.name}
      </h2>
      {team.state === "not-enough" ? (
        <p data-testid="team-not-enough">Not enough responses yet.</p>
      ) : (
        <>
          <p className="text-lg" data-testid="team-overall">
            {team.overall === null ? (
              "Overall: not enough answers to show a score"
            ) : (
              <>
                Overall: <strong className="font-semibold tabular-nums">{team.overall.toFixed(2)}</strong> out of 5
              </>
            )}
          </p>
          <div
            className="overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            tabIndex={0}
            role="region" aria-label={`${team.name} scores`}>
            <table className="w-full text-left text-sm tabular-nums">
              <caption className="sr-only">
                {team.name}: score, target and how it compares with the target, for each area
              </caption>
              <thead>
                <tr className="border-b">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Area
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Score (out of 5)
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Target
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Compared with target
                  </th>
                </tr>
              </thead>
              <tbody>
                {team.sections.map((s) => (
                  <tr key={s.name} className="border-b last:border-0">
                    <th scope="row" className="py-2 pr-3 font-normal">
                      {s.name}
                    </th>
                    <td className="py-2 pr-3">{fmt(s.mean)}</td>
                    <td className="py-2 pr-3">{s.target === null ? "None set" : s.target.toFixed(2)}</td>
                    <td className="py-2">{vsTarget(s.gap)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {team.change ? (
            <div className="space-y-2">
              <h3 className="text-lg font-semibold">Change since the last survey (survey {team.change.round})</h3>
              <ul className="space-y-1 text-sm tabular-nums" data-testid="team-change">
                {[team.change.overall, ...team.change.rows].map((r) => (
                  <li key={r.name}>
                    {r.name}: {change(r.change)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="space-y-2">
            <h3 className="text-lg font-semibold">What comments talk about</h3>
            {team.themes.length ? (
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="team-themes">
                {team.themes.map((th) => (
                  <li key={th}>{th}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No theme was raised by at least 5 people.</p>
            )}
          </div>
          {team.sections.some((x) => x.mean !== null) ? (
            <p className="print:hidden">
              <Link
                href={`/manager/results/${surveyId}/guide/${team.teamId}`}
                className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Talk about this with {team.name}: a short guide to print
              </Link>
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
