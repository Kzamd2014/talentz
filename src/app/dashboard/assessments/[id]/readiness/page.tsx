import { formatGap } from "@/lib/report/gap";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GapChart } from "@/components/report/gap-chart";
import { ScoreDial } from "@/components/report/score-dial";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAssessmentChange } from "@/lib/data/changes";
import {
  getReadinessOverTime,
  hasReadinessView,
  type Round,
  type Step,
} from "@/lib/data/readiness";
import { getResults } from "@/lib/data/results";
import { isUuid } from "@/lib/ids";
import {
  LEVEL_WORDS,
  readinessLevel,
  readinessView,
  type ReadinessView,
} from "@/lib/readiness/view";
import { cn } from "@/lib/utils";
import { PrintButton } from "../results/print-button";
import { PageSkeleton } from "@/components/page-skeleton";

export const metadata: Metadata = { title: "Readiness · Talentz" };

export default function ReadinessPage({
  params,
}: PageProps<"/dashboard/assessments/[id]/readiness">) {
  return (
    <Suspense
      fallback={<PageSkeleton />}
    >
      <Readiness params={params} />
    </Suspense>
  );
}

/** A score, or a dash that screen readers hear as words. */
function Num({
  n,
  none = "No score",
  sign = false,
}: {
  n: number | null;
  none?: string;
  sign?: boolean;
}) {
  if (n === null)
    return (
      <>
        <span aria-hidden="true">–</span>
        <span className="sr-only">{none}</span>
      </>
    );
  return <>{sign && n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2)}</>;
}
const fmt = (n: number) => n.toFixed(2);
const linkClass =
  "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** Wrapper for a table that may scroll sideways: focusable so keyboards can scroll it in every browser. */
const scrollClass =
  "overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const levelText = (score: number | null) => {
  const level = readinessLevel(score);
  return level ? LEVEL_WORDS[level] : "Not enough ratings";
};
/** Cell marks by level. The number and the level words are always there too, so colour is never the only signal. */
const LEVEL_CLASS = {
  ready: "bg-primary/20",
  "getting-there": "",
  "not-ready": "bg-brass/40",
} as const;
const cellClass = (score: number | null) => {
  const level = readinessLevel(score);
  return level ? LEVEL_CLASS[level] : "";
};

async function Readiness({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  if (!(await hasReadinessView(db, practitioner.orgId, id))) notFound();
  // The only source of figures. It enforces the 5-response floor on the server.
  const results = await getResults(db, practitioner.orgId, id);
  if (results.state === "not-found") notFound();
  const change = await getAssessmentChange(db, practitioner.orgId, id);
  const overTime = change
    ? await getReadinessOverTime(db, practitioner.orgId, change.id)
    : null;

  return (
    <div className="space-y-10">
      {results.state === "locked" ? (
        <div className="space-y-6">
          <h1 className="text-3xl font-semibold">Readiness: {results.name}</h1>
          <section
            className="max-w-xl space-y-3 rounded-xl border bg-card p-6 shadow-sm"
            data-testid="readiness-locked"
          >
            <h2 className="text-xl font-semibold">
              Readiness shows at {results.needed} responses
            </h2>
            <p className="text-sm">
              So far {results.responses}{" "}
              {results.responses === 1 ? "person has" : "people have"} answered.
              To protect people&apos;s anonymity, Talentz shows no scores or
              breakdowns until at least {results.needed} people have answered.
            </p>
          </section>
        </div>
      ) : (
        <ReadyView
          name={results.name}
          view={readinessView(results)}
          orgName={practitioner.orgName}
          changeName={change?.name ?? null}
        />
      )}
      {change && overTime ? (
        <OverTime
          changeId={change.id}
          changeName={change.name}
          rounds={overTime.rounds}
          steps={overTime.steps}
          current={id}
        />
      ) : null}
    </div>
  );
}

function ReadyView({
  name,
  view,
  orgName,
  changeName,
}: {
  name: string;
  view: ReadinessView;
  orgName: string;
  changeName: string | null;
}) {
  const lowest = view.dimensions.filter((d) => d.score !== null).slice(0, 2);
  return (
    <>
      <p className="-mb-4 text-sm text-muted-foreground print:hidden" data-testid="tab-purpose">
        Readiness reads the same answers as the Results tab as one question: how ready is this team for the change, and
        how has that moved between rounds? Use it for change updates; use Results for the full report.
      </p>
      <header className="print-keep rounded-2xl bg-ink px-6 py-7 text-white sm:px-9 sm:py-9 print:rounded-none print:border-t-4 print:border-brass print:bg-white print:px-0 print:text-foreground">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl min-w-0 flex-1 space-y-3">
            <p className="text-sm text-[#9fc2ba] print:text-muted-foreground">
              {orgName}
              {changeName ? ` · ${changeName}` : ""}
            </p>
            <h1 className="text-3xl leading-tight font-medium sm:text-4xl">
              Readiness: {name}
            </h1>
            <p
              className="leading-relaxed text-[#c9dad6] sm:text-lg print:text-foreground"
              data-testid="readiness-summary"
            >
              <strong className="font-semibold text-white print:text-foreground">
                {view.responses} people answered.
              </strong>{" "}
              Overall readiness is{" "}
              <strong className="font-semibold text-white print:text-foreground">
                {levelText(view.overall).toLowerCase()}
              </strong>
              {view.overall !== null ? ` (${fmt(view.overall)} of 5)` : ""}.
              {lowest.length
                ? ` The lowest ${lowest.length === 1 ? "area is" : "areas are"} ${lowest.map((d) => d.name).join(" and ")}.`
                : ""}
            </p>
          </div>
          <div className="flex flex-col items-end gap-4">
            {view.overall !== null ? (
              <ScoreDial score={view.overall} className="size-36 sm:size-44" />
            ) : null}
            <PrintButton />
          </div>
        </div>
      </header>
      <p className="text-sm text-muted-foreground">
        Scores are averages on a 1 to 5 scale. 4 or more reads as ready, 3 to 4
        as getting there, and under 3 as not ready yet.
      </p>

      <section aria-labelledby="dimensions-heading" className="space-y-4">
        <h2 id="dimensions-heading" className="text-xl font-semibold">
          Readiness by area, lowest first
        </h2>
        <div className="print-keep rounded-xl border bg-card p-5 shadow-sm sm:p-6">
          <GapChart
            rows={view.dimensions.flatMap((d) =>
              d.score !== null && d.target !== null
                ? [{ name: d.name, score: d.score, target: d.target }]
                : [],
            )}
          />
        </div>
        <div
          role="region"
          tabIndex={0}
          aria-label="Table of readiness by area"
          className={scrollClass}
        >
          <table className="w-full text-sm" data-testid="readiness-table">
            <caption className="sr-only">
              Readiness by area, lowest first
            </caption>
            <thead>
              <tr className="border-b bg-secondary/60 text-left">
                <th scope="col" className="px-4 py-2 font-medium">
                  Area
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Score
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Target
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Gap
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Reads as
                </th>
              </tr>
            </thead>
            <tbody>
              {view.dimensions.map((d) => (
                <tr key={d.name} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-medium">
                    {d.name}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Num n={d.score} />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    <Num n={d.target} none="No target" />
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums">
                    {d.gap === null ? <Num n={null} none="No gap" /> : formatGap(d.gap)}
                  </td>
                  <td className="px-4 py-2">{levelText(d.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="heatmap-heading" className="space-y-4">
        <h2 id="heatmap-heading" className="text-xl font-semibold">
          By group
        </h2>
        {view.heatmap.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No groups were set for the people invited, so there is no breakdown.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              A group shows only with at least 5 responses, and only when the
              rest can&apos;t be worked out from it. Withheld groups show no
              figures.
            </p>
            <p
              className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
              data-testid="heatmap-key"
            >
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block size-3 rounded-sm border bg-primary/20"
                />{" "}
                Ready (4 or more)
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block size-3 rounded-sm border"
                />{" "}
                Getting there (3 to 4)
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block size-3 rounded-sm border bg-brass/40"
                />{" "}
                Not ready yet (under 3)
              </span>
            </p>
            <div
              role="region"
              tabIndex={0}
              aria-label="Table of readiness by group"
              className={scrollClass}
            >
              <table className="w-full text-sm" data-testid="readiness-heatmap">
                <caption className="sr-only">
                  Readiness score by group and area
                </caption>
                <thead>
                  <tr className="border-b bg-secondary/60 text-left">
                    <th scope="col" className="px-4 py-2 font-medium">
                      Group
                    </th>
                    {view.heatmap.dimensions.map((d) => (
                      <th
                        key={d}
                        scope="col"
                        className="px-3 py-2 text-right font-medium"
                      >
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.heatmap.rows.map((r) => (
                    <tr key={r.group} className="border-b last:border-0">
                      <th
                        scope="row"
                        className="px-4 py-2 text-left font-medium"
                      >
                        {r.group}
                      </th>
                      {r.shown ? (
                        r.scores.map((s, n) => (
                          <td
                            key={view.heatmap.dimensions[n]}
                            className={cn(
                              "px-3 py-2 text-right tabular-nums",
                              cellClass(s),
                            )}
                          >
                            <Num n={s} />
                            {s !== null ? (
                              <span className="sr-only">
                                , {levelText(s).toLowerCase()}
                              </span>
                            ) : null}
                          </td>
                        ))
                      ) : (
                        <td
                          colSpan={view.heatmap.dimensions.length}
                          className="px-3 py-2 text-muted-foreground"
                        >
                          Withheld to protect anonymity
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}

function OverTime({
  changeId,
  changeName,
  rounds,
  steps,
  current,
}: {
  changeId: string;
  changeName: string;
  rounds: Round[];
  steps: Step[];
  current: string;
}) {
  const roundName = (r: Round) => r.label ?? r.name;
  return (
    <section aria-labelledby="over-time-heading" className="space-y-4">
      <h2 id="over-time-heading" className="text-xl font-semibold">
        How readiness moved in{" "}
        <Link href={`/dashboard/changes/${changeId}`} className={linkClass}>
          {changeName}
        </Link>
      </h2>
      <div
        role="region"
        tabIndex={0}
        aria-label="Table of rounds"
        className={scrollClass}
      >
        <table className="w-full text-sm" data-testid="readiness-rounds">
          <caption className="sr-only">
            Overall readiness in each round of the change
          </caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                Round
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Overall
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Reads as
              </th>
            </tr>
          </thead>
          <tbody>
            {rounds.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  {r.id === current ? (
                    roundName(r)
                  ) : (
                    <Link
                      href={`/dashboard/assessments/${r.id}/readiness`}
                      className={linkClass}
                    >
                      {roundName(r)}
                    </Link>
                  )}
                  {r.id === current ? (
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      (this one)
                    </span>
                  ) : null}
                </th>
                {r.state === "ready" ? (
                  <>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Num n={r.overall} />
                    </td>
                    <td className="px-4 py-2">{levelText(r.overall)}</td>
                  </>
                ) : (
                  <td colSpan={2} className="px-4 py-2 text-muted-foreground">
                    Shows at {r.needed} responses ({r.responses} so far)
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {steps.map((s) => {
        const from = rounds.find((r) => r.id === s.from)!;
        const to = rounds.find((r) => r.id === s.to)!;
        return (
          <div key={`${s.from}-${s.to}`} className="space-y-2">
            <h3 className="font-semibold">
              From {roundName(from)} to {roundName(to)}
            </h3>
            {s.state === "withheld" ? (
              <p
                className="text-sm text-muted-foreground"
                data-testid="step-withheld"
              >
                Not shown: both rounds need at least 5 responses before they can
                be compared.
              </p>
            ) : (
              <div
                role="region"
                tabIndex={0}
                aria-label={`Table of change from ${roundName(from)} to ${roundName(to)}`}
                className={scrollClass}
              >
                <table className="w-full text-sm" data-testid="readiness-step">
                  <caption className="sr-only">
                    Change in readiness from {roundName(from)} to{" "}
                    {roundName(to)}
                  </caption>
                  <thead>
                    <tr className="border-b bg-secondary/60 text-left">
                      <th scope="col" className="px-4 py-2 font-medium">
                        Area
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-medium"
                      >
                        Before
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-medium"
                      >
                        Now
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2 text-right font-medium"
                      >
                        Change
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...s.rows, s.overall].map((row) => (
                      <tr key={row.name} className="border-b last:border-0">
                        <th
                          scope="row"
                          className="px-4 py-2 text-left font-medium"
                        >
                          {row.name}
                        </th>
                        <td className="px-4 py-2 text-right tabular-nums">
                          <Num n={row.before} />
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          <Num n={row.after} />
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          <Num n={row.change} none="No change figure" sign />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
