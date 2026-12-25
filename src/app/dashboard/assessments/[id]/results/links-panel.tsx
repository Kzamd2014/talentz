"use client";

import { useState } from "react";
import { selectClass } from "@/components/plan-fields";
import { useMounted } from "@/components/report/use-mounted";
import { ScrollTable } from "@/components/scroll-table";
import { formatGap } from "@/lib/report/gap";
import { LINK_WORDS, LINKS_CAUTION, linksSummary, linksView } from "@/lib/report/links";
import type { LinkLevel, ThemeLink } from "@/lib/scoring/links";
import type { CompetencyScore } from "@/lib/scoring/score";
import { cn } from "@/lib/utils";

const MARKS: Record<LinkLevel, number> = { close: 3, some: 2, unclear: 0, opposite: 0 };
const two = (n: number | null) => (n === null ? "–" : n.toFixed(2));

/** Which sections move with a chosen one, beside their scores. Words only: the figure behind each is never sent here. */
export function LinksPanel({ links, sections, label }: { links: ThemeLink[]; sections: CompetencyScore[]; label: string }) {
  const [asked, setAsked] = useState<string>();
  const mounted = useMounted();
  const view = linksView(links, sections, asked);
  if (!view) return null;
  const targets = view.rows.some((r) => r.target !== null);
  return (
    <section aria-labelledby="links-heading" className="space-y-4" data-testid="links">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="links-heading" className="text-xl font-semibold">
          What moves with {view.outcome.name}
        </h2>
        <label className="flex flex-wrap items-center gap-2 text-sm print:hidden">
          Compare with
          <select
            value={view.outcome.id}
            onChange={(e) => setAsked(e.target.value)}
            disabled={!mounted}
            className={cn(selectClass, "w-auto max-w-full bg-card")}
          >
            {view.choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p role="status" className="max-w-3xl" data-testid="links-summary">
        {linksSummary(view)}
      </p>
      <ScrollTable label={`Table of what moves with ${view.outcome.name}`} className="print-keep rounded-xl border bg-card shadow-sm">
        <table className="w-full text-sm" data-testid="links-table">
          <caption className="sr-only">How each {label} moves with {view.outcome.name}, closest first, with its score</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                {label[0].toUpperCase() + label.slice(1)}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                With {view.outcome.name}
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Score
              </th>
              {targets ? (
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Gap to target
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {view.rows.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-normal">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={r.start ? "font-semibold" : undefined}>{r.name}</span>
                    {r.start ? <span className="rounded-full bg-brass/25 px-2 py-0.5 text-xs">Start here</span> : null}
                  </span>
                </th>
                <td className="px-4 py-2">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="flex shrink-0 gap-1">
                      {[1, 2, 3].map((n) => (
                        <span key={n} className={cn("size-2.5 rounded-full border border-primary", n <= MARKS[r.level] && "bg-primary")} />
                      ))}
                    </span>
                    {LINK_WORDS[r.level]}
                  </span>
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{two(r.mean)}</td>
                {targets ? <td className="px-4 py-2 text-right tabular-nums">{r.gap === null ? "–" : formatGap(r.gap)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      <p className="max-w-3xl text-sm text-muted-foreground" data-testid="links-caution">
        {LINKS_CAUTION} This looks at everyone who answered together, never at a group.
      </p>
    </section>
  );
}
