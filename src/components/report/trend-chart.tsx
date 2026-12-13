/**
 * A measure over time: its values as a line, its target as a dashed brass
 * line, and markers for events such as readiness rounds. Decorative for
 * screen readers: pair it with a table of the same numbers.
 */
export type TrendPoint = { date: string; value: number };
export type TrendMarker = { date: string; label: string };

const W = 640;
const H = 220;
const PAD = { left: 44, right: 24, top: 24, bottom: 32 };
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const short = (iso: string) => new Date(day(iso)).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

/** A round number at or above n, for the top of the axis. */
function niceCeil(n: number) {
  if (n <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / (step / 2)) * (step / 2);
}

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en") : n.toLocaleString("en", { maximumFractionDigits: 1 }));

export function TrendChart({
  points,
  target,
  markers = [],
  unit,
  range,
  valueLabel = "Recorded value",
  fitWidth = false,
}: {
  points: TrendPoint[];
  target: number | null;
  markers?: TrendMarker[];
  unit?: string | null;
  /** A fixed scale, such as levels 1 to 5, with a tick at each whole number. */
  range?: [number, number];
  valueLabel?: string;
  /** Shrink to fit narrow screens instead of scrolling sideways. */
  fitWidth?: boolean;
}) {
  const dates = [...points.map((p) => day(p.date)), ...markers.map((m) => day(m.date))];
  let x0 = Math.min(...dates);
  let x1 = Math.max(...dates);
  if (!Number.isFinite(x0)) return null;
  if (x1 - x0 < 30 * 86_400_000) {
    x0 -= 15 * 86_400_000;
    x1 += 15 * 86_400_000;
  }
  const values = [...points.map((p) => p.value), ...(target !== null ? [target] : [])];
  const y0 = range ? range[0] : Math.min(0, ...values);
  const y1 = range ? range[1] : niceCeil(Math.max(...values, 0) * 1.1);
  const x = (iso: string) => PAD.left + ((day(iso) - x0) / (x1 - x0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - (v - y0) / (y1 - y0)) * (H - PAD.top - PAD.bottom);
  const ticks = range ? Array.from({ length: range[1] - range[0] + 1 }, (_, n) => range[0] + n) : [y0, (y0 + y1) / 2, y1];
  const suffix = unit === "%" ? "%" : "";

  return (
    <div aria-hidden="true" className={fitWidth ? "text-xs" : "min-w-[30rem] text-xs"}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="presentation">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground">
              {fmt(t)}
              {suffix}
            </text>
          </g>
        ))}
        {markers.map((m) => (
          <g key={`${m.date}-${m.label}`}>
            <line x1={x(m.date)} x2={x(m.date)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-muted-foreground" strokeDasharray="2 3" />
            <text x={x(m.date)} y={PAD.top - 4} textAnchor="middle" className="fill-muted-foreground">
              {m.label}
            </text>
          </g>
        ))}
        {target !== null ? (
          <line x1={PAD.left} x2={W - PAD.right} y1={y(target)} y2={y(target)} className="stroke-brass" strokeWidth={2} strokeDasharray="6 4" />
        ) : null}
        {points.length > 1 ? (
          <polyline
            points={points.map((p) => `${x(p.date)},${y(p.value)}`).join(" ")}
            className="fill-none stroke-primary"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        ) : null}
        {points.map((p, n) => (
          <g key={`${p.date}-${n}`}>
            <circle cx={x(p.date)} cy={y(p.value)} r={4} className="fill-primary" />
            <text x={x(p.date)} y={H - PAD.bottom + 16} textAnchor="middle" className="fill-muted-foreground">
              {short(p.date)}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-full bg-primary" /> {valueLabel}
        </span>
        {target !== null ? (
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-brass" /> Target
          </span>
        ) : null}
        {markers.length ? (
          <span className="flex items-center gap-1.5">
            <span className="h-3 border-l border-dashed border-muted-foreground" /> Readiness round
          </span>
        ) : null}
      </div>
    </div>
  );
}
