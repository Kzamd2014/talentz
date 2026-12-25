"use client";

import { useRef } from "react";
import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from "recharts";
import { useWidth } from "@/components/use-width";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import type { Area } from "@/lib/training/compare";
import { type PeopleStage, STAGE_LABEL } from "@/lib/training/stages";
import { nameLines } from "./gap-chart";
import { useMounted } from "./use-mounted";

/** Light to dark, in the order the surveys were asked. A stage keeps its color when another is missing. */
const COLOR: Record<PeopleStage, string> = { before: "#b79af0", after: "#8f5fe3", later: "#5320ad" };
/** The palest bars get a dark edge, so they stand out from the card. */
const EDGE: Partial<Record<PeopleStage, string>> = { before: "#5320ad" };
const PRINT_WIDTH = 600;
const NARROW = 440;
const BAR = 14;
const GAP = 2;

type Datum = { name: string } & Partial<Record<PeopleStage, number>>;

function NameTick({ x, y, payload, width }: { x?: number; y?: number; payload?: { value: string }; width: number }) {
  if (x === undefined || y === undefined || !payload) return null;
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

/**
 * Each area's score at each survey, as grouped bars on the 1 to 5 scale.
 * Decorative for screen readers: pair it with a table of the same numbers.
 */
export function StageChart({ areas, stages }: { areas: Area[]; stages: PeopleStage[] }) {
  const mounted = useMounted();
  const box = useRef<HTMLDivElement>(null);
  const boxWidth = useWidth(box);
  const narrow = boxWidth !== null && boxWidth < NARROW;
  const data: Datum[] = areas.map((a) => ({ name: a.name, ...Object.fromEntries(a.points.map((p) => [p.stage, p.score])) }));
  const height = areas.length * (stages.length * (BAR + GAP) + 22) + 32;
  const config = Object.fromEntries(stages.map((s) => [s, { label: STAGE_LABEL[s], color: COLOR[s] }])) satisfies ChartConfig;

  const chart = (size?: { width: number; height: number }) => {
    const nameWidth = narrow && !size ? 104 : 150;
    return (
      <BarChart accessibilityLayer={false} {...size} data={data} layout="vertical" barGap={GAP} barCategoryGap={10} margin={{ top: 4, right: 44, bottom: 4, left: 0 }}>
        <CartesianGrid horizontal={false} stroke="var(--border)" />
        <XAxis type="number" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} height={24} tickLine={false} axisLine={false} allowDataOverflow />
        <YAxis type="category" dataKey="name" width={nameWidth} tickLine={false} axisLine={false} interval={0} tick={<NameTick width={nameWidth} />} />
        {size ? null : (
          <ChartTooltip
            cursor={{ fill: "var(--secondary)", opacity: 0.5 }}
            content={({ active, payload }) => {
              const row = active ? (payload?.[0]?.payload as Datum | undefined) : undefined;
              if (!row) return null;
              return (
                <div className="grid min-w-[9rem] gap-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                  <p className="font-medium">{row.name}</p>
                  {stages.map((s) => (
                    <p key={s} className="flex justify-between gap-4">
                      <span className="text-muted-foreground">{STAGE_LABEL[s]}</span>
                      <span className="font-mono tabular-nums">{row[s]?.toFixed(2) ?? "Not asked"}</span>
                    </p>
                  ))}
                </div>
              );
            }}
          />
        )}
        {stages.map((s) => (
          <Bar key={s} dataKey={s} fill={COLOR[s]} stroke={EDGE[s]} barSize={BAR} radius={[0, 4, 4, 0]} isAnimationActive={false}>
            <LabelList dataKey={s} position="right" formatter={(v: unknown) => (typeof v === "number" ? v.toFixed(2) : "")} style={{ fill: "var(--foreground)", fontSize: 12 }} />
          </Bar>
        ))}
      </BarChart>
    );
  };

  return (
    <div ref={box} aria-hidden="true" className="text-sm" data-testid="stage-chart">
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {stages.map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm" style={{ background: COLOR[s], border: EDGE[s] ? `1px solid ${EDGE[s]}` : undefined }} /> {STAGE_LABEL[s]}
          </span>
        ))}
      </div>
      {mounted ? (
        <>
          <ChartContainer config={config} className="aspect-auto w-full text-[length:inherit] print:hidden" style={{ height }}>
            {chart()}
          </ChartContainer>
          <div className="hidden print:block">{chart({ width: PRINT_WIDTH, height })}</div>
        </>
      ) : (
        <div style={{ height }} />
      )}
    </div>
  );
}
