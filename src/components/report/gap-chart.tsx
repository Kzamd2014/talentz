"use client";

import { useRef } from "react";
import { Bar, CartesianGrid, ComposedChart, Scatter, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { formatGap } from "@/lib/report/gap";
import { cn } from "@/lib/utils";
import { useWidth } from "@/components/use-width";
import { useMounted } from "./use-mounted";

export type GapRow = { name: string; score: number; target: number };

type Datum = GapRow & { gap: number; range: [number, number] | null };

const config = {
  score: { label: "Team score", color: "var(--primary)" },
  target: { label: "Target", color: "var(--brass)" },
} satisfies ChartConfig;

/** Width of the printed copy, in CSS pixels: fits A4 and Letter with 15mm margins. */
const PRINT_WIDTH = 600;
/** Below this width, in CSS pixels, the chart uses its phone layout. */
const NARROW = 440;

const clamp = (v: number) => Math.min(5, Math.max(1, v));

function ScoreDot({ cx, cy }: { cx?: number; cy?: number }) {
  if (cx === undefined || cy === undefined) return null;
  return <circle cx={cx} cy={cy} r={7} fill="var(--primary)" />;
}

function TargetRing({ cx, cy }: { cx?: number; cy?: number }) {
  if (cx === undefined || cy === undefined) return null;
  return <circle cx={cx} cy={cy} r={7} fill="var(--card)" stroke="var(--brass)" strokeWidth={2.5} />;
}

function GapTick({ x, y, payload, data, width }: { x?: number; y?: number; payload?: { value: string }; data: Datum[]; width: number }) {
  const row = data.find((d) => d.name === payload?.value);
  if (!row || x === undefined || y === undefined) return null;
  return (
    <text x={x + width - 10} y={y} dy="0.35em" textAnchor="end" fontWeight={600} style={{ fill: row.gap > 0 ? "var(--brass-foreground)" : "var(--primary)" }}>
      {formatGap(row.gap)}
    </text>
  );
}

/** A name on one line, or two if it is long. What still doesn't fit is cut with an ellipsis, so it never runs under the track. */
export function nameLines(name: string, max: number): string[] {
  const cut = (s: string) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  if (name.length <= max) return [name];
  const at = name.lastIndexOf(" ", max);
  if (at <= 0) return [cut(name)];
  return [name.slice(0, at), cut(name.slice(at + 1))];
}

function NameTick({ x, y, payload, width }: { x?: number; y?: number; payload?: { value: string }; width: number }) {
  if (x === undefined || y === undefined || !payload) return null;
  // Roughly 7px a character at 14px.
  const lines = nameLines(payload.value, Math.max(6, Math.floor(width / 7.2)));
  return (
    <text x={x - width + 8} y={y} textAnchor="start" style={{ fill: "var(--foreground)" }}>
      {lines.map((line, n) => (
        <tspan key={n} x={x - width + 8} dy={n === 0 ? (lines.length === 1 ? "0.35em" : "-0.2em") : "1.1em"}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

function GapTooltip({ active, payload }: { active?: boolean; payload?: { payload: Datum }[] }) {
  const row = active ? payload?.[0]?.payload : undefined;
  if (!row) return null;
  return (
    <div className="grid min-w-[9rem] gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">{row.name}</p>
      <p className="flex justify-between gap-4">
        <span className="text-muted-foreground">Team score</span>
        <span className="font-mono tabular-nums">{row.score.toFixed(2)}</span>
      </p>
      <p className="flex justify-between gap-4">
        <span className="text-muted-foreground">Target</span>
        <span className="font-mono tabular-nums">{row.target.toFixed(2)}</span>
      </p>
      <p className="flex justify-between gap-4">
        <span className="text-muted-foreground">Gap</span>
        <span className="font-mono tabular-nums">{formatGap(row.gap)}</span>
      </p>
    </div>
  );
}

/**
 * The Talentz gap chart, drawn with Recharts: a line from each score (filled
 * dot) to its target (orange ring), with the shortfall in orange and the gap
 * at the end of the row. Decorative for screen readers: pair it with a table
 * of the same numbers.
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
  const mounted = useMounted();
  const box = useRef<HTMLDivElement>(null);
  const boxWidth = useWidth(box);
  const narrow = boxWidth !== null && boxWidth < NARROW;
  const data: Datum[] = rows.map((r) => {
    const gap = Math.round((r.target - r.score) * 100) / 100;
    return { ...r, score: clamp(r.score), target: clamp(r.target), gap, range: gap > 0 ? [clamp(r.score), clamp(r.target)] : null };
  });
  const rowHeight = compact ? 30 : 38;
  const axisHeight = showAxis ? 24 : 0;
  const height = data.length * rowHeight + axisHeight + 8;

  const chart = (size?: { width: number; height: number }) => {
    // On a phone the names and gaps take less room, so the track between them stays readable. Print is always wide.
    const small = compact || (narrow && !size);
    const nameWidth = small ? (compact ? 96 : 112) : 150;
    const gapWidth = small ? 60 : 72;
    return (
      <ComposedChart
        accessibilityLayer={false}
        {...size}
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 4, bottom: 4, left: 0 }}
        barCategoryGap={0}
      >
        <XAxis
          type="number"
          domain={[1, 5]}
          ticks={[1, 2, 3, 4, 5]}
          hide={!showAxis}
          height={axisHeight}
          tickLine={false}
          axisLine={false}
          padding={{ left: 8, right: 8 }}
        />
        <YAxis
          yAxisId="name"
          type="category"
          dataKey="name"
          width={nameWidth}
          tickLine={false}
          axisLine={false}
          interval={0}
          tick={<NameTick width={nameWidth} />}
        />
        <YAxis
          yAxisId="gap"
          orientation="right"
          type="category"
          dataKey="name"
          width={gapWidth}
          tickLine={false}
          axisLine={false}
          interval={0}
          tick={<GapTick data={data} width={gapWidth} />}
        />
        {/* The 1 to 5 track behind each row. */}
        <CartesianGrid yAxisId="name" vertical={false} syncWithTicks stroke="var(--border)" strokeWidth={2} />
        {size ? null : <ChartTooltip cursor={false} content={<GapTooltip />} />}
        <Bar yAxisId="name" dataKey="range" fill="var(--brass)" barSize={4} radius={2} isAnimationActive={false} />
        <Scatter yAxisId="name" dataKey="target" shape={<TargetRing />} isAnimationActive={false} />
        <Scatter yAxisId="name" dataKey="score" shape={<ScoreDot />} isAnimationActive={false} />
      </ComposedChart>
    );
  };

  return (
    <div ref={box} aria-hidden="true" className={cn("text-sm", className)} data-testid="gap-chart">
      {mounted ? (
        <>
          <ChartContainer
            config={config}
            className="aspect-auto w-full text-[length:inherit] print:hidden"
            style={{ height }}
          >
            {chart()}
          </ChartContainer>
          <div className="hidden print:block" data-testid="print-gap-chart">
            {chart({ width: PRINT_WIDTH, height })}
          </div>
        </>
      ) : (
        <div style={{ height }} />
      )}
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
