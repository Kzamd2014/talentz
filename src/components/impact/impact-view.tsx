import Link from "next/link";
import type { ReactNode } from "react";
import { TrendChart } from "@/components/report/trend-chart";
import type { ImpactSeries } from "@/lib/data/impact";
import { chartSummary, hasChange, headlineCards, pointText, whatMoved } from "@/lib/impact/wording";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const scrollClass =
  "overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const KIND_WORD: Record<ImpactSeries["kind"], string> = {
  survey: "Survey",
  readiness: "Change readiness",
  adoption: "Adoption",
  cohort: "360 cohort",
  review: "Talent reviews",
  bench: "Succession",
};

const dateOf = (iso: string) => iso.slice(0, 10);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** "**Name** rose ..." with the name in bold. */
function bold(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

/**
 * Headline cards, "What moved" and each measure over time, with a chart, a
 * written summary and a table. Used by the dashboard, share links and the
 * manager view. Without `links`, nothing links back to the dashboard.
 */
export function ImpactView({
  series,
  links = true,
  idPrefix = "impact",
  scope,
  headingLevel = 2,
}: {
  series: ImpactSeries[];
  links?: boolean;
  idPrefix?: string;
  /** Added to region names, so two views on one page don't share them (for example a team name). */
  scope?: string;
  /** 2 on a page of its own, 3 inside a team's section. */
  headingLevel?: 2 | 3;
}) {
  const moved = whatMoved(series);
  const cards = headlineCards(series);
  const H = headingLevel === 2 ? "h2" : "h3";
  const of = scope ? ` for ${scope}` : "";
  return (
    <>
      {cards.length ? (
        <section aria-labelledby={`${idPrefix}-headline-heading`} className="space-y-3">
          <H id={`${idPrefix}-headline-heading`} className="sr-only">
            Headlines{of}
          </H>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2" data-testid="impact-cards">
            {cards.map((c) => (
              <li key={c.key} className="rounded-xl border bg-card p-5 shadow-sm print:break-inside-avoid">
                {links && c.href ? (
                  <Link href={c.href} className={`text-lg font-semibold ${linkClass}`}>
                    {c.text}
                  </Link>
                ) : (
                  <p className="text-lg font-semibold">{c.text}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {moved.length ? (
        <section aria-labelledby={`${idPrefix}-moved-heading`} className="space-y-3">
          <H id={`${idPrefix}-moved-heading`} className="text-xl font-semibold">
            What moved{scope ? <span className="sr-only">{of}</span> : null}
          </H>
          <ul className="space-y-2" data-testid="impact-moved">
            {moved.map((m) => (
              <li key={m.key} className="flex flex-wrap items-baseline gap-x-3">
                <span>{bold(m.text)}</span>
                {links && m.href ? (
                  <Link href={m.href} className={`inline-block py-1 text-sm print:hidden ${linkClass}`}>
                    See where this comes from<span className="sr-only">: {m.text.replaceAll("**", "")}</span>
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby={`${idPrefix}-trends-heading`} className="space-y-6">
        <H id={`${idPrefix}-trends-heading`} className="text-xl font-semibold">
          Over time{scope ? <span className="sr-only">{of}</span> : null}
        </H>
        {series.filter(hasChange).map((s, i) => (
          <Trend
            key={s.key}
            series={s}
            headingId={`${idPrefix}-trend-${i}`}
            links={links}
            scope={scope}
            Heading={headingLevel === 2 ? "h3" : "h4"}
          />
        ))}
      </section>
    </>
  );
}

function Trend({
  series: s,
  headingId,
  links,
  scope,
  Heading,
}: {
  series: ImpactSeries;
  headingId: string;
  links: boolean;
  scope?: string;
  Heading: "h3" | "h4";
}) {
  const sameDay = new Set(s.points.map((p) => dateOf(p.at))).size < s.points.length;
  const share = s.unit === "share";
  const name = `${KIND_WORD[s.kind]}: ${s.title}${scope ? ` (${scope})` : ""}`;
  return (
    <article aria-labelledby={headingId} className="space-y-3 print:break-inside-avoid" data-testid="impact-trend">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Heading id={headingId} className="font-semibold">
          {KIND_WORD[s.kind]}: {s.title}
        </Heading>
        {links && s.href ? (
          <Link href={s.href} className={`text-sm print:hidden ${linkClass}`}>
            Open<span className="sr-only"> {s.title}</span>
          </Link>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">{chartSummary(s)}</p>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr] print:grid-cols-1">
        {sameDay ? null : (
          <div className="rounded-xl border bg-card p-4 shadow-sm">
            <TrendChart
              fitWidth
              points={s.points.map((p) => ({ date: dateOf(p.at), value: share ? Math.round(p.value * 100) : p.value }))}
              target={s.target !== null && s.kind === "adoption" ? s.target : null}
              unit={share ? "%" : s.kind === "adoption" ? s.valueUnit : null}
              range={s.unit === "score" ? [1, 5] : undefined}
              valueLabel={s.unit === "score" ? "Average" : s.unit === "roles" ? "Roles" : share ? "Top row" : "Recorded value"}
            />
          </div>
        )}
        <div role="region" tabIndex={0} aria-label={`Figures for ${name}`} className={scrollClass}>
          <table className="w-full text-sm">
            <caption className="sr-only">{name}: each round and its figure</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">
                  Round
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Date
                </th>
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Figure
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {s.points.map((p) => (
                <tr key={`${p.sourceId}-${p.label}`}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {p.label}
                  </th>
                  <td className="px-4 py-2">{shortDate(p.at)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{pointText(s, p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </article>
  );
}
