import type { ReactNode } from "react";
import { ScrollTable } from "@/components/scroll-table";
import type { FeedbackResults } from "@/lib/data/feedback-results";
import { OTHER_RATERS_LABEL } from "@/lib/data/feedback-results";
import type { FeedbackReport as Report } from "@/lib/feedback/report";
import { firstName, personalize } from "@/lib/feedback/groups";
import { formatGap } from "@/lib/report/gap";
import { FEEDBACK_LIMITS } from "@/lib/report/limits";

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toFixed(2));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * A 360 report: strengths and gaps in plain words, the person's own view
 * beside their raters' by competency, and comment themes. The same for the
 * person, practitioners and a manager the person shared it with; only the
 * words for the person change ("you" or their name).
 */
export function FeedbackReport({
  results,
  report,
  name,
  you = false,
  showCounts = false,
  goalAction,
}: {
  results: Extract<FeedbackResults, { state: "ready" }>;
  report: Report;
  /** The person's name (their code in pseudonymous mode), for statements and questions. */
  name: string;
  /** On the person's own page: "you" instead of their name. */
  you?: boolean;
  /** How many people each column is from: for practitioners only, since the person and their manager know who was asked. */
  showCounts?: boolean;
  /** A control to add a competency to the development plan, if allowed here. */
  goalAction?: (competencyId: string, name: string) => ReactNode;
}) {
  const first = firstName(name);
  const selfLabel = you ? "You" : "Self";
  const hasOther = results.groups.some((g) => g.label === OTHER_RATERS_LABEL);
  const columns = [{ label: "All raters", responses: results.all.responses }, ...results.groups.map((g) => ({ label: g.label, responses: g.scores.responses }))];

  return (
    <div className="space-y-10">
      <p className="text-sm text-muted-foreground" data-testid="feedback-limits">
        {FEEDBACK_LIMITS}
      </p>
      <section aria-labelledby="report-summary-heading" className="print-keep space-y-4" data-testid="feedback-summary">
        <h2 id="report-summary-heading" className="text-xl font-semibold">
          In short
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
            <h3 className="font-semibold">Strengths</h3>
            {report.strengths.length ? (
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="feedback-strengths">
                {report.strengths.map((r) => (
                  <li key={r.competencyId}>
                    {r.name}: raters&apos; average {fmt(r.all)} out of 5
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No competency averaged 3.5 or more yet.</p>
            )}
          </div>
          <div className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
            <h3 className="font-semibold">Biggest gaps to target</h3>
            {report.gaps.length ? (
              <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="feedback-gaps">
                {report.gaps.map((r) => (
                  <li key={r.competencyId}>
                    {r.name}: {fmt(r.all)} against a target of {fmt(r.target)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Every competency with a target is at or above it.</p>
            )}
          </div>
        </div>
        {report.blindSpots.length ? (
          <div className="space-y-2 rounded-xl border bg-card p-5 shadow-sm" data-testid="feedback-blind-spots">
            <h3 className="font-semibold">{you ? "Where your view differs" : "Where their own view differs"}</h3>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {report.blindSpots.map(({ row, direction }) => (
                <li key={row.competencyId}>
                  {row.name}: {you ? "you rated yourself" : `${first} rated themselves`} {direction} ({fmt(row.self)}) than raters did (
                  {fmt(row.all)})
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section aria-labelledby="by-competency" className="space-y-3">
        <h2 id="by-competency" className="text-xl font-semibold">
          By competency
        </h2>
        <ScrollTable label="Scores by competency" className="rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm" data-testid="feedback-table">
            <caption className="sr-only">
              Average rating from 1 to 5 per competency: {you ? "your own" : "the person's own"}, all raters, and each group shown
            </caption>
            <thead>
              <tr className="border-b text-left">
                <th scope="col" className="px-4 py-3 font-semibold">
                  Competency
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  {selfLabel}
                </th>
                {columns.map((c) => (
                  <th key={c.label} scope="col" className="px-4 py-3 text-right font-semibold">
                    {c.label}
                    {showCounts ? <span className="block text-xs font-normal text-muted-foreground">{c.responses} people</span> : null}
                  </th>
                ))}
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Target
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Gap
                </th>
                {goalAction ? (
                  <th scope="col" className="px-4 py-3 text-right font-semibold print:hidden">
                    <span className="sr-only">Development plan</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={r.competencyId} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-medium">
                    {r.name}
                  </th>
                  <td className="px-4 py-3 text-right tabular-nums">{fmt(r.self)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmt(r.all)}</td>
                  {r.groups.map((g, n) => (
                    <td key={results.groups[n].key} className="px-4 py-3 text-right tabular-nums">
                      {fmt(g)}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right tabular-nums">{fmt(r.target)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.gap === null ? "–" : formatGap(r.gap)}</td>
                  {goalAction ? <td className="px-4 py-3 text-right print:hidden">{r.all === null ? null : goalAction(r.competencyId, r.name)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Gap compares all raters&apos; average with the target: −1.00 means a point below it.</li>
          <li>
            A group shows on its own only when 5 or more people in it answered. The manager&apos;s answers are never shown
            on their own.
            {hasOther ? ` ${OTHER_RATERS_LABEL} combines the manager and Others.` : ""} A group too small to show counts
            only in All raters.
          </li>
          <li>A dash means fewer than 5 people rated those statements, or the figure could reveal a smaller group.</li>
        </ul>
      </section>

      <section aria-labelledby="feedback-themes" className="space-y-3">
        <h2 id="feedback-themes" className="text-xl font-semibold">
          Comment themes
        </h2>
        <p className="text-sm text-muted-foreground">
          Comments are shown only as themes, never word for word, so nobody&apos;s writing can be recognised.
        </p>
        {results.themes.length ? (
          <div className="grid gap-4 md:grid-cols-2" data-testid="feedback-themes-list">
            {results.themes.map((q) => (
              <section key={q.itemId} aria-label={personalize(q.question, name)} className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
                <h3 className="font-semibold">{personalize(q.question, name)}</h3>
                <ul className="space-y-1 text-sm">
                  {q.themes.map((t) => (
                    <li key={t.name}>
                      {t.name}: {t.count === null ? "fewer than 5 comments" : plural(t.count, "comment", "comments")}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <p className="text-sm">There are no comment themes to show.</p>
        )}
      </section>
    </div>
  );
}
