import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand";
import { CenteredCard } from "@/components/centered-card";
import { ExtraResults } from "@/components/report/extra-results";
import { GapChart } from "@/components/report/gap-chart";
import { ScoreDial } from "@/components/report/score-dial";
import { getDb } from "@/db";
import { getSharedReport, type SharedReport } from "@/lib/data/shares";
import { formatGap } from "@/lib/report/gap";
import { resultsLimits } from "@/lib/report/limits";
import { dueWords } from "@/lib/plan/progress";
import { LiveRefresh } from "./live-refresh";

export const metadata: Metadata = {
  title: "Report · Talentz",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * A read-only report a practitioner shared with leaders. No sign-in: the
 * private link is the key. Everything on it comes from getSharedReport, which
 * reads results only through getResults and never returns comments.
 */
export default function SharedReportPage({ params }: PageProps<"/r/[token]">) {
  return (
    <Suspense fallback={<CenteredCard title="Loading…" />}>
      <Report params={params} />
    </Suspense>
  );
}

const fmt = (n: number | null) =>
  n === null ? (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr-only">none</span>
    </>
  ) : (
    n.toFixed(2)
  );
const signed = (n: number | null) => (n === null ? "–" : n === 0 ? "No change" : n > 0 ? `+${n.toFixed(2)}` : `−${(-n).toFixed(2)}`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const day = (iso: string) => new Date(iso).toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" });

async function Report({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Always at request time: the figures, the expiry and whether the link was turned off can all change.
  await connection();
  const report = await getSharedReport(getDb(), token);
  const updatedAt = new Date().toISOString();

  if (report.state === "unavailable") {
    return (
      <CenteredCard
        title="This link isn't available"
        description="It may have expired or been turned off. Ask the person who shared it for a new link."
      />
    );
  }

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 space-y-10 px-4 py-8 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground print:hidden">
        <Wordmark />
        <p>
          This report was shared with you to read. The link works until {day(report.expiresAt)}.{" "}
          <LiveRefresh updatedAt={updatedAt} live={!report.closed} />
        </p>
      </div>
      {report.state === "locked" ? <Locked report={report} /> : <Ready report={report} />}
      <p className="border-t pt-6 text-sm text-muted-foreground">
        Answers are anonymous. Talentz shows nothing for fewer than 5 people, never shows a group small enough to single
        anyone out, and never shows comments by group.
      </p>
    </main>
  );
}

function Locked({ report }: { report: Extract<SharedReport, { state: "locked" }> }) {
  return (
    <section className="max-w-xl space-y-3 rounded-xl border bg-card p-6 shadow-sm" data-testid="shared-locked">
      <p className="text-sm text-muted-foreground">{report.orgName}</p>
      <h1 className="text-3xl font-semibold">{report.name}</h1>
      <h2 className="text-xl font-semibold">Results show at {report.needed} responses</h2>
      <p className="text-sm">
        {report.closed
          ? `The survey closed with fewer than ${report.needed} responses, so no results can be shown.`
          : `Fewer than ${report.needed} people have answered so far. To protect people's anonymity, nothing is shown until then.`}
      </p>
    </section>
  );
}

function Ready({ report: r }: { report: Extract<SharedReport, { state: "ready" }> }) {
  const label = r.label;
  return (
    <>
      <header className="rounded-2xl bg-ink px-6 py-7 text-white sm:px-9 sm:py-9 print:rounded-none print:border-t-4 print:border-brass print:bg-white print:px-0 print:text-foreground">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl min-w-0 flex-1 basis-60 space-y-3 sm:basis-0">
            <p className="text-sm text-[#c3b6e0] print:text-muted-foreground">
              {r.orgName}
              {r.round > 1 ? `, round ${r.round}` : null}
            </p>
            <h1 className="text-3xl leading-tight font-medium sm:text-4xl">{r.name}</h1>
            <p className="leading-relaxed text-[#ddd3ef] sm:text-lg print:text-foreground" data-testid="shared-summary">
              {r.summary.map((part, n) =>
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
          {r.overall !== null ? <ScoreDial score={r.overall} className="size-36 sm:size-44" /> : null}
        </div>
      </header>
      <p className="text-sm text-muted-foreground">
        Scores are averages on a 1 to 5 scale, where 5 is &ldquo;Strongly agree&rdquo;. A gap shown with a minus sign
        means the score is below its target; a plus means above it.{" "}
        {r.behind
          ? `These figures are from the first ${r.responses} responses. They change only once 5 or more new answers are in, overall and in each group shown, so that no one's answers can be worked out by comparing them.`
          : r.closed
            ? "The survey has closed, so these figures are final."
            : "The survey is still open. These figures change only after every 5 more responses, so that no one's answers can be worked out by comparing them."}
      </p>
      <p className="text-sm text-muted-foreground" data-testid="results-limits">
        {resultsLimits(r.publishedQuestions)}
      </p>

      <section aria-labelledby="scores-heading" className="space-y-4">
        <h2 id="scores-heading" className="text-xl font-semibold">
          Scores by {label}
        </h2>
        <Table caption={`Score by ${label}`} testId="shared-scores" head={[cap(label), "Score", "Target", "Gap to target"]}>
          {r.sections.map((s) => (
            <tr key={s.name} className="border-b last:border-0">
              <th scope="row" className="px-4 py-2 text-left font-normal">
                {s.name}
              </th>
              <td className="px-4 py-2 text-right font-medium tabular-nums">{fmt(s.mean)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{fmt(s.target)}</td>
              <td className="px-4 py-2 text-right tabular-nums text-brass-foreground">{s.gap === null ? fmt(null) : formatGap(s.gap)}</td>
            </tr>
          ))}
        </Table>
      </section>

      {r.gaps.length ? (
        <section aria-labelledby="gaps-heading" className="space-y-4">
          <h2 id="gaps-heading" className="text-xl font-semibold">
            Gaps to target
          </h2>
          <p className="text-sm text-muted-foreground">
            Each line runs from the score (dot) to its target (ring), largest shortfall first. The table above has the
            same numbers.
          </p>
          <div className="rounded-xl border bg-card p-5 shadow-sm sm:p-6">
            <GapChart rows={r.gaps.map((g) => ({ name: g.name, score: g.mean, target: g.target }))} />
          </div>
        </section>
      ) : null}

      {r.extras.length ? <ExtraResults extras={r.extras} responses={r.responses} /> : null}

      {r.change.state !== "none" ? (
        <section aria-labelledby="change-heading" className="space-y-4">
          <h2 id="change-heading" className="text-xl font-semibold">
            Change since round {r.change.round}
          </h2>
          {r.change.state === "withheld" ? (
            <p className="text-sm text-muted-foreground">
              Round {r.change.round} had fewer than 5 responses, so no comparison can be shown.
            </p>
          ) : (
            <Table
              caption={`Change in score since round ${r.change.round}`}
              testId="shared-change"
              head={[cap(label), `Round ${r.change.round}`, "Now", "Change"]}
            >
              {[...r.change.rows, { name: "Overall", ...r.change.overall }].map((row) => (
                <tr key={row.name} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {row.name}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">{fmt(row.before)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmt(row.after)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{signed(row.change)}</td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      ) : null}

      {r.groups.length || r.hiddenGroups.length ? (
        <section aria-labelledby="groups-heading" className="space-y-4">
          <h2 id="groups-heading" className="text-xl font-semibold">
            Groups
          </h2>
          {r.groups.length ? (
            <Table
              caption={`Score by ${label} for each group`}
              testId="shared-groups"
              head={[cap(label), "Everyone", ...r.groups.map((g) => `${g.name} (${plural(g.responses, "response", "responses")})`)]}
            >
              {r.sections.map((s) => (
                <tr key={s.name} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {s.name}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">{fmt(s.mean)}</td>
                  {r.groups.map((g) => (
                    <td key={g.name} className="px-4 py-2 text-right tabular-nums">
                      {fmt(g.sections[s.name] ?? null)}
                    </td>
                  ))}
                </tr>
              ))}
            </Table>
          ) : null}
          {r.hiddenGroups.length ? (
            <p className="text-sm text-muted-foreground">
              Not shown, to protect anonymity: {r.hiddenGroups.join(", ")}.
            </p>
          ) : null}
        </section>
      ) : null}

      <section aria-labelledby="themes-heading" className="space-y-4">
        <h2 id="themes-heading" className="text-xl font-semibold">
          What people wrote about
        </h2>
        {r.themes.length ? (
          <>
            <p className="text-sm text-muted-foreground">
              Comment themes and how many comments fell under each. A comment can fall under more than one theme. The
              comments themselves stay with the person who ran the survey.
            </p>
            <ul className="grid gap-3 sm:grid-cols-2" data-testid="shared-themes">
              {r.themes.map((t) => (
                <li key={t.name} className="flex items-baseline justify-between gap-3 rounded-xl border bg-card px-4 py-3 shadow-sm">
                  <span className="font-medium">{t.name}</span>
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {t.count === null ? "Fewer than 5 comments" : plural(t.count, "comment", "comments")}
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">There are no comment themes to show.</p>
        )}
      </section>

      {r.plan.length ? (
        <section aria-labelledby="plan-heading" className="space-y-4">
          <h2 id="plan-heading" className="text-xl font-semibold">
            Action plan
          </h2>
          <ol className="list-none space-y-3" data-testid="shared-plan">
            {r.plan.map((item, n) => (
              <li key={n} className="rounded-xl border bg-card p-4 shadow-sm">
                <p className="font-medium">
                  <span aria-hidden="true">{n + 1}. </span>
                  {item.title}
                </p>
                {item.detail ? <p className="mt-1 text-sm whitespace-pre-line">{item.detail}</p> : null}
                {item.owner || item.due ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {[item.owner ? `Who: ${item.owner}` : "", item.due ? `By when: ${dueWords(item.due)}` : ""].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );
}

function Table({
  caption,
  head,
  testId,
  children,
}: {
  caption: string;
  head: string[];
  testId: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
      tabIndex={0}
      role="region"
      aria-label={caption}
    >
      <table className="w-full text-sm" data-testid={testId}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b bg-secondary/60 text-left">
            {head.map((h, n) => (
              <th key={h} scope="col" className={n === 0 ? "px-4 py-2 font-medium" : "px-4 py-2 text-right font-medium"}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
