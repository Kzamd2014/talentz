import { TrendChart } from "@/components/report/trend-chart";
import type { GoalProgress } from "@/lib/dev-plans/progress";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });

/** "1 level to go", "On target" or "1 level above the aim". */
export function levelsToGo(gap: number) {
  if (gap === 0) return "On target";
  const n = Math.abs(gap);
  return gap > 0 ? `${n} level${n === 1 ? "" : "s"} to go` : `${n} level${n === 1 ? "" : "s"} above the aim`;
}

/**
 * One goal's progress: a chart of the level at the start and at each
 * check-in against the aim, and the same numbers as a table (the chart is
 * hidden from screen readers).
 */
export function GoalProgressCard({ goal }: { goal: GoalProgress }) {
  const captionId = `progress-${goal.goalId}`;
  return (
    <li className="print-keep space-y-3 rounded-xl border bg-card p-5 shadow-sm" data-testid="goal-progress">
      <h3 id={captionId} className="text-lg font-semibold">
        {goal.competency}
      </h3>
      <p className="text-sm" data-testid="goal-progress-summary">
        Started at {goal.start}, now {goal.latest}, aiming for {goal.target}. {levelsToGo(goal.gap)}.
      </p>
      {goal.points.length > 1 ? (
        <TrendChart points={goal.points.map((p) => ({ date: p.date, value: p.level }))} target={goal.target} range={[1, 5]} valueLabel="Level" fitWidth />
      ) : null}
      <table className="w-full max-w-lg text-left text-sm tabular-nums" aria-labelledby={captionId}>
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-1.5 pr-3 font-medium">
              When
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Date
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Level
            </th>
            <th scope="col" className="py-1.5 font-medium">
              To the aim of {goal.target}
            </th>
          </tr>
        </thead>
        <tbody>
          {goal.points.map((p, n) => (
            <tr key={`${p.date}-${n}`} className="border-b last:border-0">
              <th scope="row" className="py-1.5 pr-3 font-normal">
                {p.label}
              </th>
              <td className="py-1.5 pr-3">{day(p.date)}</td>
              <td className="py-1.5 pr-3">{p.level}</td>
              <td className="py-1.5">{levelsToGo(goal.target - p.level)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </li>
  );
}
