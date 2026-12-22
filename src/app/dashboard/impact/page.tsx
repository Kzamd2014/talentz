import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { TrendChart } from "@/components/report/trend-chart";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getImpact, type ImpactSeries } from "@/lib/data/impact";
import { chartSummary, EMPTY_NOTE, hasChange, headlineCards, HIDDEN_NOTE, pointText, whatMoved } from "@/lib/impact/wording";

export const metadata: Metadata = { title: "Impact · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const scrollClass = "overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const PERIODS = [
  { value: "6", label: "Last 6 months", months: 6 },
  { value: "12", label: "Last 12 months", months: 12 },
  { value: "24", label: "Last 2 years", months: 24 },
  { value: "all", label: "All time", months: null },
] as const;

const KIND_WORD: Record<ImpactSeries["kind"], string> = {
  survey: "Survey",
  readiness: "Change readiness",
  adoption: "Adoption",
  cohort: "360 cohort",
  review: "Talent reviews",
  bench: "Succession",
};

/** The start of a period that ends today. */
function periodStart(months: number | null): Date | null {
  return months ? new Date(Date.now() - months * 30.44 * 86_400_000) : null;
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const dateOf = (iso: string) => iso.slice(0, 10);
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** "**Name** rose ..." with the name in bold. */
function bold(text: string): ReactNode[] {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

export default function ImpactPage({ searchParams }: PageProps<"/dashboard/impact">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Impact searchParams={searchParams} />
    </Suspense>
  );
}

async function Impact({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const practitioner = await requirePractitioner();
  const period = PERIODS.find((p) => p.value === one(query.period)) ?? PERIODS[1];
  const from = periodStart(period.months);
  const changeId = one(query.change) || null;
  const group = one(query.team) || null;
  const impact = await getImpact(getDb(), practitioner.orgId, { from, changeId, group });
  const chosenGroup = group && impact.groups.includes(group) ? group : null;
  const series = impact.series;
  const moved = whatMoved(series);
  const cards = headlineCards(series);
  const anyChange = series.some(hasChange);

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Impact</h1>
        <p className="max-w-prose text-muted-foreground">
          What has changed over time across your surveys, change readiness, adoption, 360 cohorts, talent reviews and succession. Only figures
          that already passed the 5-response floor are used.
        </p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-4 print:hidden" aria-label="Choose what to show">
        <div className="grid gap-1.5">
          <label htmlFor="impact-period" className="text-sm font-medium">
            Period
          </label>
          <select id="impact-period" name="period" defaultValue={period.value} className={selectClass}>
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="impact-change" className="text-sm font-medium">
            Change project
          </label>
          <select id="impact-change" name="change" defaultValue={changeId ?? ""} className={selectClass}>
            <option value="">All</option>
            {impact.changes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {impact.groups.length ? (
          <div className="grid gap-1.5">
            <label htmlFor="impact-team" className="text-sm font-medium">
              Team or group
            </label>
            <select id="impact-team" name="team" defaultValue={chosenGroup ?? ""} className={selectClass}>
              <option value="">Everyone</option>
              {impact.groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>

      {impact.hidden > 0 ? (
        <p className="max-w-prose text-sm text-muted-foreground" data-testid="impact-hidden">
          {HIDDEN_NOTE}
        </p>
      ) : null}

      {!anyChange ? (
        <section aria-labelledby="impact-empty-heading" className="space-y-2 rounded-xl border bg-card p-6" data-testid="impact-empty">
          <h2 id="impact-empty-heading" className="font-semibold">
            Nothing to compare yet
          </h2>
          <p className="max-w-prose">{EMPTY_NOTE}</p>
        </section>
      ) : (
        <>
          {cards.length ? (
            <section aria-labelledby="headline-heading" className="space-y-3">
              <h2 id="headline-heading" className="sr-only">
                Headlines
              </h2>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="impact-cards">
                {cards.map((c) => (
                  <li key={c.key} className="rounded-xl border bg-card p-5 shadow-sm">
                    <Link href={c.href} className={`text-lg font-semibold ${linkClass}`}>
                      {c.text}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {moved.length ? (
          <section aria-labelledby="moved-heading" className="space-y-3">
            <h2 id="moved-heading" className="text-xl font-semibold">
              What moved
            </h2>
            <ul className="space-y-2" data-testid="impact-moved">
              {moved.map((m) => (
                <li key={m.key} className="flex flex-wrap items-baseline gap-x-3">
                  <span>{bold(m.text)}</span>
                  <Link href={m.href} className={`text-sm ${linkClass}`}>
                    See where this comes from<span className="sr-only">: {m.text.replaceAll("**", "")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          ) : null}

          <section aria-labelledby="trends-heading" className="space-y-6">
            <h2 id="trends-heading" className="text-xl font-semibold">
              Over time
            </h2>
            {series.filter(hasChange).map((s, i) => (
              <Trend key={s.key} series={s} headingId={`trend-${i}`} />
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function Trend({ series: s, headingId }: { series: ImpactSeries; headingId: string }) {
  const sameDay = new Set(s.points.map((p) => dateOf(p.at))).size < s.points.length;
  const share = s.unit === "share";
  return (
    <article aria-labelledby={headingId} className="space-y-3" data-testid="impact-trend">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={headingId} className="font-semibold">
          {KIND_WORD[s.kind]}: {s.title}
        </h3>
        <Link href={s.href} className={`text-sm ${linkClass}`}>
          Open<span className="sr-only"> {s.title}</span>
        </Link>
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
        <div role="region" tabIndex={0} aria-label={`Figures for ${KIND_WORD[s.kind]}: ${s.title}`} className={scrollClass}>
          <table className="w-full text-sm">
            <caption className="sr-only">{s.title}: each round and its figure</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Round</th>
                <th scope="col" className="px-4 py-2 font-medium">Date</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Figure</th>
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
