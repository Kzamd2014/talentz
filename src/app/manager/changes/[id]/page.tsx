import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { PageSkeleton } from "@/components/page-skeleton";
import { TrendChart } from "@/components/report/trend-chart";
import { getDb } from "@/db";
import { requireManager } from "@/lib/auth/session";
import { STAGES } from "@/lib/changes/plan";
import { getTeamChange, type ManagerMeasure, type TeamReadiness } from "@/lib/data/team-changes";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "Change · Talentz" };

const scrollClass =
  "overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const STAGE_FOR_MANAGERS = { prepare: "Before it starts", launch: "At launch", sustain: "Afterwards" } as const;
const num = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
const withUnit = (n: number, unit: string | null) => (unit === "%" ? `${num(n)}%` : unit ? `${num(n)} ${unit}` : num(n));
const HIDDEN = "Hidden (too few answers)";
const moved = (n: number | null) => {
  if (n === null) return HIDDEN;
  const r = Math.round(n * 100) / 100;
  return r > 0 ? `up ${r.toFixed(2)}` : r < 0 ? `down ${(-r).toFixed(2)}` : "no change";
};

export default function ManagerChangePage({ params }: PageProps<"/manager/changes/[id]">) {
  return (
    <div className="max-w-4xl space-y-8">
      <p className="text-sm text-muted-foreground">
        <Link href="/manager" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>Your teams
        </Link>
      </p>
      <Suspense fallback={<PageSkeleton />}>
        <Change params={params} />
      </Suspense>
    </div>
  );
}

async function Change({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manager = await requireManager();
  if (!isUuid(id)) notFound();
  const view = await getTeamChange(getDb(), manager.orgId, manager.userId, id);
  if (!view) notFound();
  return (
    <>
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold">{view.name}</h1>
        <p className="text-sm text-muted-foreground">
          Starts {day(view.startDate)}
          {view.goLiveDate ? ` · goes live ${day(view.goLiveDate)}` : ""}
        </p>
        {view.goLiveDate && view.goLiveDate >= isoDay(new Date()) ? (
          <AddToCalendar href={`/manager/calendar/go-live/${id}`} label="Add go-live date to calendar" mayChange />
        ) : null}
      </header>

      <section aria-labelledby="readiness-heading" className="space-y-4">
        <h2 id="readiness-heading" className="text-2xl font-semibold">
          How ready your teams are
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Scores are out of 5, from finished readiness surveys. Higher means more ready. A team shows only when at least 5
          people in it answered, and nothing here says who answered.
        </p>
        {view.teams.length === 0 ? (
          <p className="text-sm text-muted-foreground">No readiness results for your teams yet.</p>
        ) : (
          view.teams.map((t) => <TeamReadinessCard key={t.teamId} team={t} />)
        )}
      </section>

      <AdoptionSection measures={view.adoption} />

      <section aria-labelledby="actions-heading" className="space-y-3">
        <h2 id="actions-heading" className="text-2xl font-semibold">
          Your actions in the change plan
        </h2>
        <p className="text-sm text-muted-foreground">Actions in the plan that name you as the owner, grouped by when they happen.</p>
        {view.actions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No actions in the plan name you as the owner.</p>
        ) : (
          STAGES.map((stage) => {
            const items = view.actions.filter((a) => a.stage === stage);
            if (!items.length) return null;
            return (
              <div key={stage} className="space-y-2" data-testid={`manager-stage-${stage}`}>
                <h3 className="font-semibold">{STAGE_FOR_MANAGERS[stage]}</h3>
                <ol className="list-decimal space-y-2 pl-6">
                  {items.map((a, n) => (
                    <li key={n}>
                      <span className="font-medium">{a.title}</span>
                      {a.detail ? <span className="block text-sm whitespace-pre-line">{a.detail}</span> : null}
                      {a.due ? <span className="block text-sm text-muted-foreground">When: {a.due}</span> : null}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })
        )}
      </section>
    </>
  );
}

function TeamReadinessCard({ team }: { team: TeamReadiness }) {
  const headingId = `readiness-${team.teamId}`;
  const label = (id: string) => team.rounds.find((r) => r.id === id)?.label ?? "";
  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm" data-testid="team-readiness">
      <h3 id={headingId} className="text-xl font-semibold">
        {team.name}
      </h3>
      <div role="region" tabIndex={0} aria-label={`${team.name} readiness by survey`} className={scrollClass}>
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">{team.name}: overall readiness in each survey, oldest first</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                Survey
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Readiness (out of 5)
              </th>
            </tr>
          </thead>
          <tbody>
            {team.rounds.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <th scope="row" className="px-4 py-1.5 text-left font-normal">
                  {r.label}
                </th>
                <td className="px-4 py-1.5">{r.state === "ready" && r.overall !== null ? r.overall.toFixed(2) : HIDDEN}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {team.steps.length ? (
        <div className="space-y-2" data-testid="team-steps">
          {team.steps.map((s) => (
            <div key={`${s.from}-${s.to}`}>
              <h4 className="font-medium">
                From {label(s.from)} to {label(s.to)}
              </h4>
              {s.state === "ready" ? (
                <ul className="list-disc space-y-0.5 pl-5 text-sm tabular-nums">
                  {[s.overall, ...s.rows].map((r) => (
                    <li key={r.name}>
                      {r.name}: {moved(r.change)}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Not enough answers in both surveys to show change.</p>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function standing(m: ManagerMeasure) {
  const latest = m.values.at(-1);
  if (!latest) return "No values yet.";
  const now = `Latest: ${withUnit(latest.value, m.unit)} on ${day(latest.date)}.`;
  return m.target === null ? now : `${now} Target: ${withUnit(m.target, m.unit)}.`;
}

function AdoptionSection({ measures }: { measures: ManagerMeasure[] }) {
  return (
    <section aria-labelledby="adoption-heading" className="space-y-6">
      <h2 id="adoption-heading" className="text-2xl font-semibold">
        Is the change taking hold?
      </h2>
      <p className="text-sm text-muted-foreground">Figures your organization tracks to see whether the change is being used.</p>
      {measures.length === 0 ? <p className="text-sm text-muted-foreground">No adoption measures yet.</p> : null}
      {measures.map((m, n) => (
        <div key={n} className="space-y-3" data-testid="manager-measure">
          <h3 className="font-semibold">{m.name}</h3>
          <p className="text-sm">{standing(m)}</p>
          {m.values.length ? (
            <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
              <div className="overflow-x-auto rounded-xl border bg-card p-4 shadow-sm">
                <TrendChart points={m.values} target={m.target} unit={m.unit} fitWidth />
              </div>
              <div role="region" tabIndex={0} aria-label={`Values for ${m.name}`} className={scrollClass}>
                <table className="w-full text-sm">
                  <caption className="sr-only">
                    Values for {m.name}, oldest first{m.target !== null ? `, against a target of ${withUnit(m.target, m.unit)}` : ""}
                  </caption>
                  <thead>
                    <tr className="border-b bg-secondary/60 text-left">
                      <th scope="col" className="px-4 py-2 font-medium">
                        Date
                      </th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">
                        Value
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.values.map((v) => (
                      <tr key={v.date} className="border-b last:border-0">
                        <th scope="row" className="px-4 py-1.5 text-left font-normal">
                          {day(v.date)}
                        </th>
                        <td className="px-4 py-1.5 text-right tabular-nums">{withUnit(v.value, m.unit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}
