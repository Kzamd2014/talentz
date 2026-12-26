"use client";

import { type ReactNode, useId, useState } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Scatter, XAxis, YAxis } from "recharts";
import { ScrollTable } from "@/components/scroll-table";
import { Button } from "@/components/ui/button";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";

/**
 * Results charts. Each chart is hidden from screen readers and paired with a
 * table that holds the same numbers: the table is always in the page for
 * screen readers, and "Show as table" makes it visible for everyone.
 */

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toFixed(2));

export function ChartFigure({
  title,
  summary,
  chartNote,
  chart,
  printChart,
  table,
}: {
  title: string;
  summary: string;
  /** Explains marks drawn only in the chart, so it hides in table view. */
  chartNote?: string;
  chart: ReactNode;
  /** A fixed-width copy for printing, since a resizing chart doesn't resize for the page. */
  printChart: ReactNode;
  table: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  const headingId = useId();
  return (
    <figure aria-labelledby={headingId} className="space-y-3 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="font-semibold">
            {title}
          </h3>
          <figcaption className="text-sm text-muted-foreground">
            {summary}
            {chartNote && !asTable ? ` ${chartNote}` : null}
          </figcaption>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="print:hidden"
          aria-pressed={asTable}
          onClick={() => setAsTable(!asTable)}
        >
          {asTable ? "Show as chart" : "Show as table"}
        </Button>
      </div>
      {asTable ? null : (
        <div aria-hidden="true" className="print:hidden">
          {chart}
        </div>
      )}
      <div aria-hidden="true" className="hidden print:block" data-testid="print-chart">
        {printChart}
      </div>
      {asTable ? (
        <ScrollTable label={`${title}, as a table`} className="print:sr-only">
          {table}
        </ScrollTable>
      ) : (
        <div className="sr-only">{table}</div>
      )}
    </figure>
  );
}

// ---- Scores by competency -------------------------------------------------

export type ScoreRow = {
  name: string;
  score: number | null;
  target: number | null;
};

const scoreConfig = {
  score: { label: "Score", color: "#6f35d6" },
  target: { label: "Target", color: "#d9681a" },
} satisfies ChartConfig;

function TargetTick(props: { cx?: number; cy?: number; payload?: ScoreRow }) {
  const { cx, cy, payload } = props;
  if (cx === undefined || cy === undefined || payload?.target === null || payload?.target === undefined) return null;
  return (
    <rect
      x={cx - 1.5}
      y={cy - 11}
      width={3}
      height={22}
      rx={1.5}
      fill="var(--color-target)"
      stroke="#fff"
      strokeWidth={1}
    />
  );
}

/** Width of the printed charts, in CSS pixels: fits A4 and Letter with 15mm margins. */
const PRINT_WIDTH = 600;

/** Chart colors as CSS variables, for the printed copy outside ChartContainer. */
const cssVars = (config: ChartConfig) =>
  Object.fromEntries(Object.entries(config).map(([k, v]) => [`--color-${k}`, "color" in v ? v.color : undefined]));

export function ScoreChart({ rows, label }: { rows: ScoreRow[]; label: string }) {
  const hasTargets = rows.some((r) => r.target !== null);
  const height = Math.max(160, rows.length * 44 + 40);
  const chart = (size?: { width: number; height: number }) => (
    <ComposedChart
      accessibilityLayer={false}
      {...size}
      data={rows}
      layout="vertical"
      margin={{ left: 8, right: 40, top: 4, bottom: 4 }}
      barCategoryGap={10}
    >
      <CartesianGrid horizontal={false} />
      <XAxis type="number" domain={[0, 5]} ticks={[0, 1, 2, 3, 4, 5]} tickLine={false} axisLine={false} />
      <YAxis type="category" dataKey="name" width={130} tickLine={false} axisLine={false} interval={0} />
      {size ? null : <ChartTooltip cursor={false} content={<ChartTooltipContent />} />}
      <Bar dataKey="score" fill="var(--color-score)" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
        <LabelList
          dataKey="score"
          position="right"
          className="fill-foreground"
          formatter={(v: unknown) => fmt(v as number)}
        />
      </Bar>
      {hasTargets ? <Scatter dataKey="target" shape={<TargetTick />} isAnimationActive={false} /> : null}
    </ComposedChart>
  );
  return (
    <ChartFigure
      title={`Score by ${label}`}
      summary={`Average score out of 5 for each ${label}.`}
      chartNote={hasTargets ? "The orange line marks the target." : undefined}
      chart={
        <ChartContainer config={scoreConfig} className="aspect-auto w-full" style={{ height }}>
          {chart()}
        </ChartContainer>
      }
      printChart={<div style={cssVars(scoreConfig)}>{chart({ width: PRINT_WIDTH, height })}</div>}
      table={
        <table className="w-full text-sm">
          <caption className="sr-only">Score by {label}</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="py-2 pr-4 font-medium">
                {label[0].toUpperCase() + label.slice(1)}
              </th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">
                Score
              </th>
              {hasTargets ? (
                <th scope="col" className="py-2 text-right font-medium">
                  Target
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-b last:border-0">
                <th scope="row" className="py-2 pr-4 text-left font-normal">
                  {r.name}
                </th>
                <td className="py-2 pr-4 text-right tabular-nums">{fmt(r.score)}</td>
                {hasTargets ? <td className="py-2 text-right tabular-nums">{fmt(r.target)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}

// ---- How people answered (distribution) -----------------------------------

export type DistributionRow = {
  name: string;
  counts: number[];
  dontKnow: number;
};

// Diverging and colour-blind safe: browns for disagree, gray for neutral, greens for agree.
const SCALE = [
  { key: "r1", label: "Strongly disagree", color: "#a3460c" },
  { key: "r2", label: "Disagree", color: "#f2b27a" },
  { key: "r3", label: "Neither", color: "#e6dde3" },
  { key: "r4", label: "Agree", color: "#b79af0" },
  { key: "r5", label: "Strongly agree", color: "#6f35d6" },
] as const;

const distConfig = Object.fromEntries(
  SCALE.map((s) => [s.key, { label: s.label, color: s.color }]),
) satisfies ChartConfig;

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

export function DistributionChart({
  rows,
  label,
  responses,
}: {
  rows: DistributionRow[];
  label: string;
  /** How many people answered, shown beside the bars so small samples are read with care. */
  responses: number;
}) {
  const data = rows.map((r) => {
    const total = r.counts.reduce((a, b) => a + b, 0);
    return {
      name: r.name,
      ...Object.fromEntries(SCALE.map((s, i) => [s.key, total ? (r.counts[i] / total) * 100 : 0])),
    };
  });
  const height = Math.max(160, rows.length * 44 + 40);
  const legend = (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" aria-hidden="true">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {SCALE.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="inline-block size-3 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </li>
        ))}
      </ul>
      <span className="text-xs font-semibold text-foreground tabular-nums" data-testid="distribution-n">
        n = {responses} people
      </span>
    </div>
  );
  const chart = (size?: { width: number; height: number }) => (
    <BarChart
      accessibilityLayer={false}
      {...size}
      data={data}
      layout="vertical"
      margin={{ left: 8, right: 8, top: 4, bottom: 4 }}
      barCategoryGap={10}
    >
      <XAxis
        type="number"
        domain={[0, 100]}
        ticks={[0, 25, 50, 75, 100]}
        tickFormatter={(v) => `${v}%`}
        tickLine={false}
        axisLine={false}
      />
      <YAxis type="category" dataKey="name" width={130} tickLine={false} axisLine={false} interval={0} />
      {size ? null : (
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              formatter={(value, name) => <TooltipLine name={String(name)} value={Number(value)} />}
            />
          }
        />
      )}
      {SCALE.map((s, i) => (
        <Bar
          key={s.key}
          dataKey={s.key}
          stackId="a"
          fill={`var(--color-${s.key})`}
          stroke={size ? "#fff" : "var(--card)"}
          strokeWidth={2}
          maxBarSize={22}
          isAnimationActive={false}
          radius={i === 0 ? [4, 0, 0, 4] : i === SCALE.length - 1 ? [0, 4, 4, 0] : 0}
        />
      ))}
    </BarChart>
  );
  return (
    <ChartFigure
      title="How people answered"
      summary={`Share of answers at each point on the scale, for each ${label}, from ${responses} people. "Don't know" answers are left out.${
        responses < 20 ? " With this few people, one person's answers move a share by several points, so read small differences with care." : ""
      }`}
      chart={
        <div className="space-y-3">
          {legend}
          <ChartContainer config={distConfig} className="aspect-auto w-full" style={{ height }}>
            {chart()}
          </ChartContainer>
        </div>
      }
      printChart={
        <div className="space-y-3" style={cssVars(distConfig)}>
          {legend}
          {chart({ width: PRINT_WIDTH, height })}
        </div>
      }
      table={
        <table className="w-full min-w-[36rem] text-sm">
          <caption className="sr-only">How people answered, as a share of answers</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="py-2 pr-4 font-medium">
                {label[0].toUpperCase() + label.slice(1)}
              </th>
              {SCALE.map((s) => (
                <th key={s.key} scope="col" className="py-2 pr-3 text-right font-medium">
                  {s.label}
                </th>
              ))}
              <th scope="col" className="py-2 text-right font-medium">
                Don&apos;t know
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const total = r.counts.reduce((a, b) => a + b, 0);
              return (
                <tr key={r.name} className="border-b last:border-0">
                  <th scope="row" className="py-2 pr-4 text-left font-normal">
                    {r.name}
                  </th>
                  {r.counts.map((n, i) => (
                    <td key={i} className="py-2 pr-3 text-right tabular-nums">
                      {pct(n, total)}% ({n})
                    </td>
                  ))}
                  <td className="py-2 text-right tabular-nums">{r.dontKnow}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      }
    />
  );
}

function TooltipLine({ name, value }: { name: string; value: number }) {
  const s = SCALE.find((x) => x.key === name);
  return (
    <div className="flex w-full items-center gap-2">
      <span className="inline-block size-2.5 rounded-[2px]" style={{ background: s?.color }} />
      <span className="text-muted-foreground">{s?.label ?? name}</span>
      <span className="ml-auto font-mono font-medium tabular-nums">{Math.round(value)}%</span>
    </div>
  );
}
