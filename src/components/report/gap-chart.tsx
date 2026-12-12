import { formatGap } from "@/lib/report/gap";
import { cn } from "@/lib/utils";

export type GapRow = { name: string; score: number; target: number };

/** Position on a 1 to 5 scale, as a percentage of the track. */
const at = (v: number) => `${((Math.min(5, Math.max(1, v)) - 1) / 4) * 100}%`;

/**
 * The Talentz gap chart: a line from each score (filled dot) to its target
 * (brass ring), with the gap in brass. Decorative for screen readers: pair it
 * with a table of the same numbers.
 */
export function GapChart({
  rows,
  compact = false,
  showAxis = true,
  className,
}: {
  rows: GapRow[];
  compact?: boolean;
  showAxis?: boolean;
  className?: string;
}) {
  const grid = compact ? "grid-cols-[5.5rem_1fr_3.5rem]" : "grid-cols-[minmax(7rem,11rem)_1fr_4.5rem]";
  return (
    <div aria-hidden="true" className={cn("text-sm", className)}>
      <ul className={cn("space-y-1", compact && "space-y-0.5")}>
        {rows.map((r) => {
          const gap = Math.round((r.target - r.score) * 100) / 100;
          const below = gap > 0;
          return (
            <li key={r.name} className={cn("grid items-center gap-3", grid, compact ? "py-1" : "py-1.5")}>
              <span className="truncate" title={r.name}>
                {r.name}
              </span>
              <span className="relative h-5">
                <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded bg-border" />
                {below ? (
                  <span
                    className="absolute top-1/2 h-1 -translate-y-1/2 rounded bg-brass"
                    style={{ left: at(r.score), width: `calc(${at(r.target)} - ${at(r.score)})` }}
                  />
                ) : null}
                <span
                  className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-brass bg-card"
                  style={{ left: at(r.target) }}
                />
                <span
                  className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
                  style={{ left: at(r.score) }}
                />
              </span>
              <span className={cn("text-right font-semibold tabular-nums", below ? "text-brass-foreground" : "text-primary")}>
                {formatGap(gap)}
              </span>
            </li>
          );
        })}
      </ul>
      {showAxis ? (
        <div className={cn("mt-1 grid gap-3 text-xs text-muted-foreground", grid)}>
          <span />
          <span className="flex justify-between">
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n}>{n}</span>
            ))}
          </span>
          <span />
        </div>
      ) : null}
      {showAxis ? (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-full bg-primary" /> Team score
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3 rounded-full border-2 border-brass" /> Target
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-1 w-4 rounded bg-brass" /> Points below target
          </span>
        </div>
      ) : null}
    </div>
  );
}
