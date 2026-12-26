import type { Metadata } from "next";
import { Suspense } from "react";
import { ImpactView } from "@/components/impact/impact-view";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getAiSettingsView } from "@/lib/data/ai";
import { getImpact } from "@/lib/data/impact";
import { listImpactShares } from "@/lib/data/impact-share";
import { periodFor, PERIODS, periodStart } from "@/lib/impact/periods";
import { EMPTY_NOTE, hasChange, HIDDEN_NOTE } from "@/lib/impact/wording";
import { ImpactSharePanel } from "./share-panel";
import { ImpactSummaryDraft } from "./summary-draft";

export const metadata: Metadata = { title: "Impact · Talentz" };

const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-base md:text-sm shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const today = () => new Date().toLocaleDateString("en", { dateStyle: "long", timeZone: "UTC" });
const nowIso = () => new Date().toISOString();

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
  const period = periodFor(one(query.period));
  const from = periodStart(period.months);
  const changeId = one(query.change) || null;
  const group = one(query.team) || null;
  const impact = await getImpact(getDb(), practitioner.orgId, { from, changeId, group });
  const chosenGroup = group && impact.groups.includes(group) ? group : null;
  const series = impact.series;
  const anyChange = series.some(hasChange);
  const [shares, ai] = await Promise.all([listImpactShares(getDb(), practitioner.orgId), getAiSettingsView(getDb(), practitioner.orgId)]);
  const changeName = changeId ? impact.changes.find((c) => c.id === changeId)?.name : undefined;
  const choice = { period: period.value, changeId: changeName ? changeId : null, group: chosenGroup };
  const choiceText = [period.label, changeName ?? "All change projects", chosenGroup ?? "Everyone"].join(" · ");

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold">Impact</h1>
          {anyChange ? <PrintPageButton label="Print or save as PDF" /> : null}
        </div>
        <p className="hidden text-sm print:block" data-testid="print-note">
          Impact report printed from Talentz on {today()}. Showing: {choiceText}. Only figures that passed the 5-response floor are
          included, and nobody is named.
        </p>
        <p className="max-w-prose text-muted-foreground print:hidden">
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
          {/* Without an AI key, or for one team, the "What moved" sentences below are the summary: a team's figures never go to AI. */}
          {ai.hasKey && !chosenGroup ? <ImpactSummaryDraft choice={choice} /> : null}
          <ImpactView series={series} />
        </>
      )}

      <ImpactSharePanel
        choice={choice}
        choiceText={choiceText}
        canShare={anyChange}
        now={nowIso()}
        shares={shares.map((x) => ({
          id: x.id,
          label: x.label,
          shows: x.filterText,
          views: x.views,
          expiresAt: x.expiresAt.toISOString(),
          turnedOffAt: x.turnedOffAt?.toISOString() ?? null,
          lastOpenedAt: x.lastOpenedAt?.toISOString() ?? null,
        }))}
      />
    </div>
  );
}
