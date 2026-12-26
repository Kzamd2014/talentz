"use client";

import { useId, useState } from "react";
import { ScrollTable } from "@/components/scroll-table";
import type { ExploreRound, ExploreView } from "@/lib/data/explore";
import { selectClass } from "@/components/form-field";
import { formatGap } from "@/lib/report/gap";
import { round2 } from "@/lib/scoring/score";
import { cn } from "@/lib/utils";

/**
 * The interactive results view: pick who (everyone or one group), pick an
 * earlier round to compare with, and open a section to see its statements.
 * It only ever receives figures from getExploreData, which cuts them down
 * from getResults, so there is nothing in the browser it shouldn't show.
 */

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toFixed(2));

/** A missing figure: a dash on screen, words for screen readers. */
function Missing({ label = "none" }: { label?: string }) {
  return (
    <>
      <span aria-hidden="true" className="text-muted-foreground">
        –
      </span>
      <span className="sr-only">{label}</span>
    </>
  );
}

const figure = (n: number | null | undefined) => (n === null || n === undefined ? <Missing /> : n.toFixed(2));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function change(before: number | null | undefined, after: number | null) {
  if (before === null || before === undefined || after === null) return null;
  return round2(after - before);
}

function ChangeText({ by }: { by: number | null }) {
  if (by === null) return <Missing label="not available" />;
  if (by === 0) return <span>No change</span>;
  return <span className={by > 0 ? "text-primary" : "text-brass-foreground"}>{by > 0 ? `+${by.toFixed(2)}` : `−${(-by).toFixed(2)}`}</span>;
}

export function ResultsExplorer({
  label,
  views,
  hiddenGroups,
  rounds,
  lockedRounds,
}: {
  label: "competency" | "theme" | "section";
  views: ExploreView[];
  hiddenGroups: string[];
  rounds: ExploreRound[];
  lockedRounds: number[];
}) {
  const [viewKey, setViewKey] = useState(views[0].key);
  const [roundId, setRoundId] = useState(rounds[0]?.id ?? "");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const ids = useId();

  const view = views.find((v) => v.key === viewKey) ?? views[0];
  const everyone = view.key === "everyone";
  const round = rounds.find((r) => r.id === roundId) ?? null;
  const before = round?.views[view.key] ?? null;
  const comparing = round !== null;

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section id="explore-results" aria-labelledby={`${ids}-heading`} className="space-y-4 print:hidden" data-testid="explorer">
      <div className="space-y-1">
        <h2 id={`${ids}-heading`} className="text-xl font-semibold">
          Explore results
        </h2>
        <p className="text-sm text-muted-foreground">
          Switch between everyone and each group, compare with an earlier round, and open a {label} to see its
          statements.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-x-8 gap-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium">Show results for</legend>
          <div className="flex flex-wrap gap-2">
            {views.map((v) => (
              <label
                key={v.key}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1.5 text-sm focus-within:outline-hidden focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                  v.key === view.key ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-secondary",
                )}
              >
                <input
                  type="radio"
                  name={`${ids}-view`}
                  value={v.key}
                  checked={v.key === view.key}
                  onChange={() => setViewKey(v.key)}
                  className="sr-only"
                />
                {v.label}
                <span className={cn("ml-1.5 tabular-nums", v.key === view.key ? "text-primary-foreground/80" : "text-muted-foreground")}>
                  ({plural(v.responses, "response", "responses")})
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {rounds.length ? (
          <div className="space-y-2">
            <label htmlFor={`${ids}-round`} className="block text-sm font-medium">
              Compare with
            </label>
            <select
              id={`${ids}-round`}
              value={roundId}
              onChange={(e) => setRoundId(e.target.value)}
              className={cn(selectClass, "w-auto bg-background")}
            >
              <option value="">No comparison</option>
              {rounds.map((r) => (
                <option key={r.id} value={r.id}>
                  Round {r.round} ({plural(r.views.everyone.responses, "response", "responses")})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="space-y-1 text-sm text-muted-foreground">
        <p aria-live="polite" aria-atomic="true" data-testid="explorer-summary">
          <span className="font-medium text-foreground">{view.label}</span>: {plural(view.responses, "response", "responses")},
          overall <span className="font-medium text-foreground tabular-nums">{fmt(view.overall)}</span> of 5
          {comparing && before ? (
            <>
              , <ChangeText by={change(before.overall, view.overall)} /> since round {round.round}
            </>
          ) : null}
          .
        </p>
        {comparing && !before ? (
          <p data-testid="explorer-no-round-group">
            {view.label} wasn&apos;t shown in round {round.round} (fewer than 5 responses, or no one in that group), so
            there is nothing to compare with.
          </p>
        ) : null}
        {!everyone ? (
          <p data-testid="explorer-group-note">
            Statement scores are shown for everyone only, so that a small set of answers can&apos;t be worked out.
          </p>
        ) : null}
      </div>

      <ScrollTable label="Scores for the chosen group" className="rounded-xl border bg-card shadow-sm">
        <table className="w-full text-sm" data-testid="explorer-table">
          <caption className="sr-only">
            Score by {label} for {view.label}
            {comparing && before ? `, with change since round ${round.round}` : ""}
          </caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                {cap(label)}
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Score
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Target
              </th>
              <th scope="col" className="px-4 py-2 text-right font-medium">
                Gap to target
              </th>
              {comparing && before ? (
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Change since round {round.round}
                </th>
              ) : null}
            </tr>
          </thead>
          {view.sections.map((s) => {
            const isOpen = everyone && open.has(s.id);
            const panelId = `${ids}-${s.id}`;
            return (
              <tbody key={s.id} className="border-b last:border-0">
                <tr>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {everyone && s.statements.length ? (
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? panelId : undefined}
                        onClick={() => toggle(s.id)}
                        className="-my-1 inline-flex min-h-8 items-center gap-2 rounded py-1 text-left underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
                      >
                        <span aria-hidden="true" className={cn("inline-block transition-transform", isOpen && "rotate-90")}>
                          ›
                        </span>
                        {s.name}
                        <span className="sr-only">, statements</span>
                      </button>
                    ) : (
                      s.name
                    )}
                  </th>
                  <td className="px-4 py-2 text-right font-medium tabular-nums">{figure(s.mean)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{figure(s.target)}</td>
                  <td className="px-4 py-2 text-right tabular-nums text-brass-foreground">
                    {s.gap === null ? <Missing /> : formatGap(s.gap)}
                  </td>
                  {comparing && before ? (
                    <td className="px-4 py-2 text-right tabular-nums">
                      <ChangeText by={change(before.sections[s.name], s.mean)} />
                    </td>
                  ) : null}
                </tr>
                {isOpen ? (
                  <tr id={panelId}>
                    <td colSpan={comparing && before ? 5 : 4} className="bg-secondary/30 px-4 py-3">
                      <ul className="space-y-2" aria-label={`Statements in ${s.name}`}>
                        {s.statements.map((st) => (
                          <li key={st.id} className="flex items-baseline justify-between gap-4">
                            <span>{st.text}</span>
                            <span className="shrink-0 tabular-nums">
                              {st.suppressed ? (
                                <span className="text-muted-foreground">Too few answers to show</span>
                              ) : (
                                <>
                                  <span className="sr-only">average </span>
                                  <span className="font-medium">{fmt(st.mean)}</span>{" "}
                                  <span className="text-muted-foreground">({plural(st.rated, "answer", "answers")})</span>
                                </>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ) : null}
              </tbody>
            );
          })}
        </table>
      </ScrollTable>

      {hiddenGroups.length ? (
        <p className="text-sm text-muted-foreground" data-testid="explorer-hidden-groups">
          Not offered, to protect anonymity: {hiddenGroups.join(", ")}.
        </p>
      ) : null}
      {lockedRounds.length ? (
        <p className="text-sm text-muted-foreground" data-testid="explorer-locked-rounds">
          {lockedRounds.length === 1
            ? `Round ${lockedRounds[0]} can't be compared with: fewer than 5 people answered.`
            : `Rounds ${[...lockedRounds].reverse().slice(0, -1).join(", ")} and ${lockedRounds[0]} can't be compared with: fewer than 5 people answered in each.`}
        </p>
      ) : null}
    </section>
  );
}
