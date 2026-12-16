"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { cn } from "@/lib/utils";
import { useMounted } from "./use-mounted";

/**
 * A measure over time, drawn with Recharts: its values as a line, its target
 * as a dashed orange line, and markers for events such as readiness rounds.
 * Decorative for screen readers: pair it with a table of the same numbers.
 */
export type TrendPoint = { date: string; value: number };
export type TrendMarker = { date: string; label: string };

const H = 220;
/** Width of the printed copy, in CSS pixels: fits A4 and Letter with 15mm margins. */
const PRINT_WIDTH = 600;
const DAY = 86_400_000;
const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const short = (t: number) => new Date(t).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

/** A round number at or above n, for the top of the axis. */
function niceCeil(n: number) {
  if (n <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / (step / 2)) * (step / 2);
}

const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en") : n.toLocaleString("en", { maximumFractionDigits: 1 }));

const config = {
  value: { label: "Recorded value", color: "var(--primary)" },
} satisfies ChartConfig;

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
  const mounted = useMounted();
  const dates = [...points.map((p) => day(p.date)), ...markers.map((m) => day(m.date))];
  let x0 = Math.min(...dates);
  let x1 = Math.max(...dates);
  if (!Number.isFinite(x0)) return null;
  if (x1 - x0 < 30 * DAY) {
    x0 -= 15 * DAY;
    x1 += 15 * DAY;
  }
  const values = [...points.map((p) => p.value), ...(target !== null ? [target] : [])];
  const y0 = range ? range[0] : Math.min(0, ...values);
  const y1 = range ? range[1] : niceCeil(Math.max(...values, 0) * 1.1);
  const yTicks = range ? Array.from({ length: range[1] - range[0] + 1 }, (_, n) => range[0] + n) : [y0, (y0 + y1) / 2, y1];
  const suffix = unit === "%" ? "%" : "";
  const data = points.map((p) => ({ t: day(p.date), value: p.value }));
  const xTicks = [...new Set(data.map((d) => d.t))];

  const chart = (size?: { width: number; height: number }) => (
    <LineChart accessibilityLayer={false} {...size} data={data} margin={{ top: 30, right: 32, bottom: 4, left: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--border)" />
      <XAxis
        type="number"
        dataKey="t"
        scale="time"
        domain={[x0, x1]}
        ticks={xTicks}
        tickFormatter={short}
        tickLine={false}
        axisLine={false}
        allowDuplicatedCategory={false}
      />
      <YAxis
        type="number"
        domain={[y0, y1]}
        ticks={yTicks}
        tickFormatter={(v: number) => `${fmt(v)}${suffix}`}
        width={44}
        tickLine={false}
        axisLine={false}
        allowDataOverflow
      />
      {size ? null : (
        <ChartTooltip
          cursor={{ stroke: "var(--border)" }}
          content={({ active, payload }) => {
            const p = active ? (payload?.[0]?.payload as { t: number; value: number } | undefined) : undefined;
            if (!p) return null;
            return (
              <div className="grid gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                <p className="font-medium">{short(p.t)}</p>
                <p className="flex justify-between gap-4">
                  <span className="text-muted-foreground">{valueLabel}</span>
                  <span className="font-mono tabular-nums">
                    {fmt(p.value)}
                    {suffix}
                  </span>
                </p>
                {target !== null ? (
                  <p className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Target</span>
                    <span className="font-mono tabular-nums">
                      {fmt(target)}
                      {suffix}
                    </span>
                  </p>
                ) : null}
              </div>
            );
          }}
        />
      )}
      {markers.map((m) => (
        <ReferenceLine
          key={`${m.date}-${m.label}`}
          x={day(m.date)}
          stroke="var(--muted-foreground)"
          strokeDasharray="2 3"
          label={{ value: m.label, position: "top", offset: 12, fill: "var(--muted-foreground)", fontSize: 12 }}
        />
      ))}
      {target !== null ? <ReferenceLine y={target} stroke="var(--brass)" strokeWidth={2} strokeDasharray="6 4" /> : null}
      <Line
        dataKey="value"
        type="linear"
        stroke="var(--primary)"
        strokeWidth={2.5}
        dot={{ r: 4, fill: "var(--primary)", stroke: "var(--primary)" }}
        activeDot={{ r: 6, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }}
        isAnimationActive={false}
      />
    </LineChart>
  );

  return (
    <div aria-hidden="true" className={cn("text-xs", !fitWidth && "overflow-x-auto")} data-testid="trend-chart">
      {mounted ? (
        <>
          <div className={cn(!fitWidth && "min-w-[30rem]", "print:hidden")}>
            <ChartContainer config={config} className="aspect-auto w-full" style={{ height: H }}>
              {chart()}
            </ChartContainer>
          </div>
          <div className="hidden print:block" data-testid="print-trend-chart">
            {chart({ width: PRINT_WIDTH, height: H })}
          </div>
        </>
      ) : (
        <div style={{ height: H }} />
      )}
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
