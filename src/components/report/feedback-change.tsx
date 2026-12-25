import Link from "next/link";
import { ScrollTable } from "@/components/scroll-table";
import type { FeedbackComparison } from "@/lib/data/reruns";
import type { ChangeRow } from "@/lib/scoring/score";

const fmt = (n: number | null) => (n === null ? "–" : n.toFixed(2));
const signed = (n: number | null) => (n === null ? "–" : n === 0 ? "No change" : n > 0 ? `+${n.toFixed(2)}` : n.toFixed(2));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Change since the last round of a 360: a bar per competency for all raters
 * (hidden from screen readers) and the same figures, plus each group shown in
 * both rounds and the person's own view, in a table.
 */
export function FeedbackChange({
  comparison: c,
  you = false,
  plan,
}: {
  comparison: Exclude<FeedbackComparison, { state: "none" }>;
  /** On the person's own page. */
  you?: boolean;
  /** Practitioners only: the person's open development plan, to record how far goals moved. */
  plan?: { href: string; goals: string[] } | null;
}) {
  if (c.state === "withheld") {
    return (
      <section aria-labelledby="feedback-change-heading" className="space-y-3">
        <h2 id="feedback-change-heading" className="text-xl font-semibold">
          Change since round {c.round}
        </h2>
        <p className="text-sm text-muted-foreground" data-testid="feedback-change-withheld">
          Round {c.round} had no report (fewer than 5 people answered), so no change can be shown.
        </p>
      </section>
    );
  }

  const [all, ...others] = c.sets;
  const rows = [...all.rows, all.overall];
  const otherChange = (set: (typeof others)[number], name: string): number | null =>
    (name === "Overall" ? set.overall : set.rows.find((r) => r.name === name))?.change ?? null;
  const biggest = Math.max(0.5, ...rows.map((r) => Math.abs(r.change ?? 0)));
  const ownLabel = (label: string, key: string) => (key === "self" ? (you ? "Your own view" : "Own view") : label);
  const goalRows = plan ? plan.goals.map((g) => ({ goal: g, row: all.rows.find((r) => r.name === g) })) : [];

  return (
    <section aria-labelledby="feedback-change-heading" className="print-keep space-y-4" data-testid="feedback-change">
      <h2 id="feedback-change-heading" className="text-xl font-semibold">
        Change since round {c.round}
      </h2>
      <p className="text-sm text-muted-foreground">
        Raters&apos; average out of 5 in round {c.round} ({plural(c.responses, "rater", "raters")}) and now. A positive
        change means the average went up.
        {c.groupsLeftOut
          ? " A group's change shows only when it had enough answers to show on its own in both rounds."
          : null}
      </p>

      <div aria-hidden="true" className="space-y-2 rounded-xl border bg-card p-5 shadow-sm" data-testid="feedback-change-bars">
        {rows.map((r: ChangeRow) => {
          const width = r.change === null ? 0 : (Math.abs(r.change) / biggest) * 50;
          return (
            <div key={r.name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem] sm:grid-cols-[14rem_1fr_5rem] items-center gap-3 text-sm">
              <span className={r.name === "Overall" ? "font-medium" : undefined}>{r.name}</span>
              <span className="relative h-4 rounded bg-secondary/60">
                <span className="absolute inset-y-0 left-1/2 w-px bg-border" />
                {r.change ? (
                  <span
                    className={`absolute inset-y-0.5 rounded ${r.change > 0 ? "bg-primary" : "bg-brass"}`}
                    style={r.change > 0 ? { left: "50%", width: `${width}%` } : { right: "50%", width: `${width}%` }}
                  />
                ) : null}
              </span>
              <span className="text-right tabular-nums">{signed(r.change)}</span>
            </div>
          );
        })}
      </div>

      <ScrollTable label="Change by competency" className="rounded-xl border bg-card shadow-sm">
        <table className="w-full text-sm" data-testid="feedback-change-table">
          <caption className="sr-only">Change in average since round {c.round}, by competency</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                Competency
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                All raters, round {c.round}
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                All raters, now
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                All raters, change
              </th>
              {others.map((s) => (
                <th key={s.key} scope="col" className="px-4 py-2 text-right font-medium">
                  {ownLabel(s.label, s.key)}, change
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className={r.name === "Overall" ? "border-t-2 font-medium" : "border-b last:border-0"}>
                <th scope="row" className="px-4 py-2 text-left font-normal">
                  {r.name === "Overall" ? <span className="font-medium">Overall</span> : r.name}
                </th>
                <td className="px-4 py-2 text-right tabular-nums">{fmt(r.before)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{fmt(r.after)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{signed(r.change)}</td>
                {others.map((s) => (
                  <td key={s.key} className="px-4 py-2 text-right tabular-nums">
                    {signed(otherChange(s, r.name))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      {rows.some((r) => r.change === null) ? (
        <p className="text-sm text-muted-foreground">
          A dash means the competency wasn&apos;t in round {c.round} under the same name, or had too few ratings to show.
        </p>
      ) : null}

      {plan ? (
        <div className="space-y-2 rounded-xl border bg-card p-5 shadow-sm" data-testid="feedback-change-plan">
          <h3 className="font-semibold">Development plan</h3>
          {goalRows.length ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {goalRows.map(({ goal, row }) => (
                <li key={goal}>
                  {goal}: {row ? `all raters' change ${signed(row.change)}` : "not measured in this 360"}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">The plan has no goals yet.</p>
          )}
          <p className="text-sm">
            <Link href={plan.href} className="font-medium underline underline-offset-4">
              Open the development plan
            </Link>{" "}
            to record how far each goal has moved in a check-in.
          </p>
        </div>
      ) : null}
    </section>
  );
}
