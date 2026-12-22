import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ImpactView } from "@/components/impact/impact-view";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { getTeamImpact } from "@/lib/data/team-impact";
import { periodFor, PERIODS, periodStart } from "@/lib/impact/periods";
import { hasChange, HIDDEN_NOTE } from "@/lib/impact/wording";

export const metadata: Metadata = { title: "Your teams over time · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const today = () => new Date().toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" });

/** A manager's own teams over time: the team results they already see, round by round. */
export default function ManagerImpactPage({ searchParams }: PageProps<"/manager/impact">) {
  return (
    <div className="space-y-8">
      <p className="text-sm print:hidden">
        <Link href="/manager" className={linkClass}>
          Your teams
        </Link>
      </p>
      <Suspense fallback={<PageSkeleton />}>
        <TeamImpactView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function TeamImpactView({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const manager = await requireManager();
  const period = periodFor(one(query.period));
  const teams = await getTeamImpact(getDb(), manager.orgId, manager.userId, { from: periodStart(period.months) });
  const anyChange = teams.some((t) => t.series.some(hasChange));

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold">Your teams over time</h1>
          {anyChange ? <PrintPageButton label="Print or save as PDF" /> : null}
        </div>
        <p className="hidden text-sm print:block" data-testid="print-note">
          Printed from Talentz on {today()}. Showing: {period.label}. Only figures from groups of 5 or more people are included, and
          nobody is named.
        </p>
        <p className="max-w-prose text-muted-foreground print:hidden">
          How your teams&apos; survey results changed from one round to the next. These are the same figures as each survey&apos;s team
          results, side by side.
        </p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-4 print:hidden" aria-label="Choose what to show">
        <div className="grid gap-1.5">
          <label htmlFor="team-impact-period" className="text-sm font-medium">
            Period
          </label>
          <select id="team-impact-period" name="period" defaultValue={period.value} className={selectClass}>
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>

      {teams.map((t, i) => {
        const changed = t.series.some(hasChange);
        return (
          <section key={t.teamId} aria-labelledby={`team-${i}-heading`} className="space-y-6" data-testid="team-impact">
            <h2 id={`team-${i}-heading`} className="text-2xl font-semibold">
              {t.name}
            </h2>
            {t.hidden > 0 ? <p className="max-w-prose text-sm text-muted-foreground">{HIDDEN_NOTE}</p> : null}
            {changed ? (
              <ImpactView series={t.series} idPrefix={`team-${i}`} scope={t.name} headingLevel={3} />
            ) : (
              <p className="max-w-prose" data-testid="team-impact-empty">
                Nothing to compare yet. Change shows here once a survey has been run again and {t.name}&apos;s results were shown both
                times.
              </p>
            )}
          </section>
        );
      })}
      {teams.length === 0 ? <p>{manager.orgName} hasn&apos;t added you to a team yet.</p> : null}
    </div>
  );
}
