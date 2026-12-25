import { ScrollTable } from "@/components/scroll-table";
import type { CohortRollup } from "@/lib/data/cohorts";

const fmt = (n: number | null) => (n === null ? "–" : n.toFixed(2));
const signed = (n: number | null) => (n === null ? "–" : n === 0 ? "No change" : n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * A cohort's 360 roll-up: averages and gaps per competency across people,
 * how much people differ, and change where reruns exist. Only cohort-level
 * figures; bars repeat the tables and are hidden from screen readers.
 */
export function CohortRollupView({ rollup: r }: { rollup: Exclude<CohortRollup, { state: "not-found" }> }) {
  if (r.state === "unavailable") {
    return (
      <section className="max-w-xl space-y-3 rounded-xl border bg-card p-6 shadow-sm" data-testid="cohort-unavailable">
        <h2 className="text-xl font-semibold">This roll-up isn&apos;t available right now</h2>
        <p className="text-sm">
          To keep everyone&apos;s feedback private, a roll-up shows only when no one person&apos;s results could be worked out
          from it. Ask your people team if you need it.
        </p>
      </section>
    );
  }
  if (r.state === "too-few") {
    return (
      <section className="max-w-xl space-y-3 rounded-xl border bg-card p-6 shadow-sm" data-testid="cohort-too-few">
        <h2 className="text-xl font-semibold">Not enough finished 360s yet</h2>
        <p className="text-sm">
          {plural(r.people, "person in this cohort has", "people in this cohort have")} a finished 360 report.{" "}
          {plural(r.needed - r.people, "more is", "more are")} needed.
        </p>
        <p className="text-sm text-muted-foreground">
          To keep everyone&apos;s feedback private, a roll-up shows only once {r.needed} or more people have a finished 360
          with at least 5 raters.
        </p>
      </section>
    );
  }
  if (r.state === "withheld") {
    return (
      <section className="max-w-xl space-y-3 rounded-xl border bg-card p-6 shadow-sm" data-testid="cohort-withheld">
        <h2 className="text-xl font-semibold">The roll-up is paused</h2>
        <p className="text-sm">
          The 360s behind this roll-up differ by 1 to 4 people from a roll-up already shown in your organization. Comparing
          the two would show those people&apos;s own results, so it shows again once 5 or more people&apos;s 360s have been
          added or taken away since then.
        </p>
      </section>
    );
  }

  const rows = [...r.competencies, r.overall];
  return (
    <div className="space-y-10">
      <section aria-labelledby="cohort-scores-heading" className="print-keep space-y-4" data-testid="cohort-rollup">
        <h2 id="cohort-scores-heading" className="text-xl font-semibold">
          Scores across the cohort
        </h2>
        <p className="text-sm text-muted-foreground" data-testid="cohort-summary">
          Based on {plural(r.people, "person's", "people's")} latest 360
          {r.responses === null ? "" : ` (${r.responses} rater responses in all)`}
          {r.members > r.people ? `; ${plural(r.members - r.people, "member has", "members have")} no finished 360 yet` : ""}.
          Each person counts once, with their raters&apos; average. &quot;Spread&quot; shows how much people differ: under
          0.5 is close together, over 1 is far apart. No one person&apos;s scores are shown.
        </p>
        <div aria-hidden="true" className="space-y-2 rounded-xl border bg-card p-5 shadow-sm" data-testid="cohort-bars">
          {rows.map((c) => (
            <div key={c.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.5rem] sm:grid-cols-[14rem_1fr_3.5rem] items-center gap-3 text-sm">
              <span className={c.name === "Overall" ? "font-medium" : undefined}>{c.name}</span>
              <span className="relative h-4 rounded bg-secondary/60">
                {c.mean !== null ? <span className="absolute inset-y-0.5 left-0 rounded bg-primary" style={{ width: `${(c.mean / 5) * 100}%` }} /> : null}
                {c.target !== null ? <span className="absolute -inset-y-0.5 w-0.5 bg-brass" style={{ left: `${(c.target / 5) * 100}%` }} /> : null}
              </span>
              <span className="text-right tabular-nums">{fmt(c.mean)}</span>
            </div>
          ))}
        </div>
        <ScrollTable label="Cohort scores by competency" className="rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm" data-testid="cohort-table">
            <caption className="sr-only">Average score out of 5 across the cohort, by competency</caption>
            <thead>
              <tr className="border-b bg-secondary/60 text-left">
                <th scope="col" className="px-4 py-2 font-medium">Competency</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Average</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Target</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Gap to target</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Spread</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.name} className={c.name === "Overall" ? "border-t-2 font-medium" : "border-b last:border-0"}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {c.name === "Overall" ? <span className="font-medium">Overall</span> : c.name}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">{fmt(c.mean)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmt(c.target)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{c.gap === null ? "–" : c.gap <= 0 ? "Met" : c.gap.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{fmt(c.spread)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      </section>

      <section aria-labelledby="cohort-change-heading" className="print-keep space-y-4">
        <h2 id="cohort-change-heading" className="text-xl font-semibold">
          Change since the last round
        </h2>
        {r.change.state === "none" ? (
          <p className="text-sm text-muted-foreground" data-testid="cohort-change-none">
            No one in the cohort has a finished rerun of their 360 yet.
          </p>
        ) : r.change.state === "unavailable" ? (
          <p className="text-sm text-muted-foreground" data-testid="cohort-change-unavailable">
            Change since the last round isn&apos;t available for this group right now.
          </p>
        ) : r.change.state === "too-few" ? (
          <p className="text-sm text-muted-foreground" data-testid="cohort-change-too-few">
            {plural(r.change.people, "person has", "people have")} a finished rerun. Change shows once {r.change.needed} or
            more do.
          </p>
        ) : r.change.state === "withheld" ? (
          <p className="text-sm text-muted-foreground" data-testid="cohort-change-withheld">
            Change is paused: the reruns behind it differ by 1 to 4 people from change already shown. It shows again once 5
            or more have been added or taken away.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Average change in raters&apos; scores for the {r.change.people} people whose latest 360 is a rerun. A positive
              change means scores went up.
            </p>
            <ScrollTable label="Cohort change by competency" className="rounded-xl border bg-card shadow-sm">
              <table className="w-full text-sm" data-testid="cohort-change-table">
                <caption className="sr-only">Average change since the last round, by competency</caption>
                <thead>
                  <tr className="border-b bg-secondary/60 text-left">
                    <th scope="col" className="px-4 py-2 font-medium">Competency</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">Average change</th>
                  </tr>
                </thead>
                <tbody>
                  {[...r.change.rows, { name: "Overall", change: r.change.overall }].map((c) => (
                    <tr key={c.name} className={c.name === "Overall" ? "border-t-2 font-medium" : "border-b last:border-0"}>
                      <th scope="row" className="px-4 py-2 text-left font-normal">
                        {c.name === "Overall" ? <span className="font-medium">Overall</span> : c.name}
                      </th>
                      <td className="px-4 py-2 text-right tabular-nums">{signed(c.change)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          </>
        )}
      </section>
    </div>
  );
}
