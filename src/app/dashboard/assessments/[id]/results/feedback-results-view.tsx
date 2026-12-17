import type { FeedbackResults } from "@/lib/data/feedback-results";
import { OTHER_RATERS_LABEL } from "@/lib/data/feedback-results";
import { formatGap } from "@/lib/report/gap";
import type { Scores } from "@/lib/scoring/score";
import { FrozenNote } from "./frozen-note";

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toFixed(2));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A 360's results for practitioners: the person's own view beside their raters', by group. */
export function FeedbackResultsView({ results }: { results: Exclude<FeedbackResults, { state: "not-found" }> }) {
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

  const columns: { label: string; scores: Scores }[] = [{ label: "All raters", scores: results.all }, ...results.groups];
  const comps = results.all.competencies.filter((c) => c.items.length > 0);
  const selfMean = (id: string) => results.self?.competencies.find((c) => c.competencyId === id)?.mean ?? null;
  const groupMean = (scores: Scores, id: string) => scores.competencies.find((c) => c.competencyId === id)?.mean ?? null;
  const hasOther = results.groups.some((g) => g.label === OTHER_RATERS_LABEL);

  return (
    <div className="space-y-10">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">Results: {results.name}</h1>
        <p className="text-muted-foreground" data-testid="feedback-results-summary">
          {plural(results.responses, "rater", "raters")} answered.{" "}
          {results.self ? "The person's own ratings are shown beside theirs." : "The person hasn't rated themselves."}
        </p>
        {results.frozenAt ? <FrozenNote frozenAt={results.frozenAt} /> : null}
      </header>

      <section aria-labelledby="by-competency" className="space-y-3">
        <h2 id="by-competency" className="text-xl font-semibold">
          By competency
        </h2>
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm" data-testid="feedback-table">
            <caption className="sr-only">
              Average rating from 1 to 5 per competency: the person&apos;s own, all raters, and each group shown
            </caption>
            <thead>
              <tr className="border-b text-left">
                <th scope="col" className="px-4 py-3 font-semibold">
                  Competency
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Self
                </th>
                {columns.map((c) => (
                  <th key={c.label} scope="col" className="px-4 py-3 text-right font-semibold">
                    {c.label}
                    <span className="block text-xs font-normal text-muted-foreground">{c.scores.responses} people</span>
                  </th>
                ))}
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Target
                </th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">
                  Gap
                </th>
              </tr>
            </thead>
            <tbody>
              {comps.map((c) => (
                <tr key={c.competencyId} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-medium">
                    {c.name}
                  </th>
                  <td className="px-4 py-3 text-right tabular-nums">{fmt(selfMean(c.competencyId))}</td>
                  {columns.map((col) => (
                    <td key={col.label} className="px-4 py-3 text-right tabular-nums">
                      {fmt(groupMean(col.scores, c.competencyId))}
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right tabular-nums">{fmt(c.target)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c.gap === null ? "–" : formatGap(c.gap)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Gap compares all raters&apos; average with the target: −1.00 means a point below it.</li>
          <li>
            A group shows on its own only when 5 or more people in it answered. The manager&apos;s answers are never shown
            on their own.
            {hasOther ? ` ${OTHER_RATERS_LABEL} combines the manager and Others.` : ""} A group too small to show
            counts only in All raters.
          </li>
          <li>A dash means fewer than 5 people rated those statements, or the figure could reveal a smaller group.</li>
        </ul>
      </section>

      <section aria-labelledby="feedback-themes" className="space-y-3">
        <h2 id="feedback-themes" className="text-xl font-semibold">
          Comment themes
        </h2>
        <p className="text-sm text-muted-foreground">
          Comments are shown only as themes, never word for word, because the person may know their raters&apos; writing.
        </p>
        {results.themes.length ? (
          <div className="grid gap-4 md:grid-cols-2" data-testid="feedback-themes-list">
            {results.themes.map((q) => (
              <section key={q.itemId} aria-label={q.question} className="space-y-2 rounded-xl border bg-card p-5 shadow-sm">
                <h3 className="font-semibold">{q.question}</h3>
                <ul className="space-y-1 text-sm">
                  {q.themes.map((t) => (
                    <li key={t.name}>
                      {t.name}: {plural(t.count, "comment", "comments")}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <p className="text-sm">No comments yet.</p>
        )}
      </section>
    </div>
  );
}
