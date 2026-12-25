import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { READINESS_LIMITS } from "@/lib/report/limits";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { levelText, Num, ReadinessRounds } from "@/components/report/readiness-rounds";
import { SlidesButton } from "@/components/report/slides-button";
import { StakeholderGrid } from "@/components/report/stakeholder-grid";
import { TrendChart } from "@/components/report/trend-chart";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { sizeWord } from "@/lib/affected/validate";
import { STAGE_WORDS, STAGES } from "@/lib/changes/plan";
import { type ChangeReport, getChangeReport, type ReportMeasure } from "@/lib/data/change-report";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { influenceWord, supportWord } from "@/lib/stakeholders/validate";
import { dueWords, progressSummary, progressWords } from "@/lib/plan/progress";
import { PrintButton } from "../../../assessments/[id]/results/print-button";
import { ScrollTable } from "@/components/scroll-table";
import { MapToggle } from "./map-toggle";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/report">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Change report · ${change.name} · Talentz` : "Change report · Talentz" };
}

export default function ChangeReportPage({ params, searchParams }: PageProps<"/dashboard/changes/[id]/report">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Report params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const num = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
const withUnit = (n: number, unit: string | null) => (unit === "%" ? `${num(n)}%` : unit ? `${num(n)} ${unit}` : num(n));
const DONE = { "map-on": "The stakeholder map is now in this report.", "map-off": "The stakeholder map is now left out of this report." } as const;

async function Report({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { done } = await searchParams;
  const doneMessage = done === "map-on" || done === "map-off" ? DONE[done] : "";
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const report = await getChangeReport(getDb(), practitioner.orgId, id);
  if (!report) notFound();
  const latest = report.latest;

  return (
    <div className="space-y-10">
      <div className="space-y-3 print:hidden">
        <BackLink href={`/dashboard/changes/${id}`}>{report.name}</BackLink>
        <p className="max-w-2xl text-sm text-muted-foreground">
          One page for leaders on how this change is going. Readiness figures show only for rounds with at least 5
          responses, and never by group.
        </p>
      </div>

      <header className="print-keep rounded-2xl bg-ink px-6 py-7 text-white sm:px-9 sm:py-9 print:rounded-none print:border-t-4 print:border-brass print:bg-white print:px-0 print:text-foreground">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl min-w-0 flex-1 basis-60 space-y-3 sm:basis-0">
            <p className="text-sm text-[#c3b6e0] print:text-muted-foreground">{practitioner.orgName} · Change report</p>
            <h1 id="report-heading" tabIndex={-1} className="text-3xl leading-tight font-medium outline-none sm:text-4xl">
              {report.name}
            </h1>
            <p className="leading-relaxed text-[#ddd3ef] sm:text-lg print:text-foreground" data-testid="report-summary">
              Started {day(report.startDate)}
              {report.goLiveDate ? `, going live ${day(report.goLiveDate)}` : ""}.{" "}
              {latest ? (
                <>
                  In the {latest.round} round, {latest.responses} people answered. Overall readiness:{" "}
                  <strong className="font-semibold text-white print:text-foreground">{levelText(latest.overall)}</strong>
                  {latest.overall !== null ? ` (${latest.overall.toFixed(2)} of 5)` : ""}.
                </>
              ) : (
                "No readiness round has 5 or more responses yet."
              )}
            </p>
            {report.description ? <p className="whitespace-pre-line text-[#ddd3ef] print:text-foreground">{report.description}</p> : null}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <SlidesButton kind="change" id={id} />
            <PrintButton />
          </div>
        </div>
      </header>

      <section aria-labelledby="report-options-heading" className="max-w-3xl space-y-3 rounded-xl border bg-card p-5 shadow-sm print:hidden">
        <h2 id="report-options-heading" tabIndex={-1} className="text-lg font-semibold outline-none">
          Report settings
        </h2>
        <p className="text-sm" data-testid="report-map-setting">
          {report.showsMap
            ? "This report includes the stakeholder map: names and where each person stands. It also shows the titles and due dates of plan actions about them and about the sponsor. Notes, groups and other details stay out."
            : "This report leaves out the stakeholder map, which is private to practitioners. Include it only if everyone who will see the report should see it."}
        </p>
        <p id="slides-note" className="text-sm">
          Download slides makes a PowerPoint file of this report, with charts you can edit. This setting applies to it
          too, and a file you have already shared doesn&apos;t change.
        </p>
        <MapToggle changeId={id} on={report.showsMap} />
        {doneMessage ? <FocusOnMount id="report-options-heading" /> : null}
        <p role="status" className="text-sm font-medium" data-testid="report-status">
          {doneMessage}
        </p>
      </section>

      <ReadinessSection report={report} />
      <AffectedSection changeId={id} groups={report.affected} leftOut={report.affectedLeftOut} />
      <AdoptionSection measures={report.adoption} markers={report.markers} />
      <PlanSection changeId={id} plan={report.plan} />
      {report.stakeholders ? <MapSection list={report.stakeholders} /> : null}
    </div>
  );
}

function ReadinessSection({ report }: { report: ChangeReport }) {
  const latest = report.latest;
  return (
    <section aria-labelledby="report-readiness-heading" className="space-y-4">
      <h2 id="report-readiness-heading" className="text-2xl font-semibold">
        Readiness
      </h2>
      {report.rounds.length === 0 ? (
        <p className="text-sm text-muted-foreground">No readiness rounds yet.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Scores are averages on a 1 to 5 scale. 4 or more reads as ready, 3 to 4 as getting there, and under 3 as not
            ready yet. {READINESS_LIMITS}
          </p>
          <ReadinessRounds rounds={report.rounds} steps={report.steps} links={false} />
        </>
      )}
      {latest ? (
        <div className="space-y-2">
          <h3 className="font-semibold">By area in the {latest.round} round, lowest first</h3>
          <ScrollTable label="Table of readiness by area" className="rounded-xl border bg-card shadow-sm">
            <table className="w-full text-sm" data-testid="report-areas">
              <caption className="sr-only">
                Readiness by area in the {latest.round} round, with targets
              </caption>
              <thead>
                <tr className="border-b bg-secondary/60 text-left">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Area
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Score
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Target
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Reads as
                  </th>
                </tr>
              </thead>
              <tbody>
                {latest.dimensions.map((d) => (
                  <tr key={d.name} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-2 text-left font-medium">
                      {d.name}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Num n={d.score} />
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <Num n={d.target} none="No target" />
                    </td>
                    <td className="px-4 py-2">{levelText(d.score)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </div>
      ) : null}
    </section>
  );
}

function AffectedSection({ changeId, groups, leftOut }: { changeId: string; groups: ChangeReport["affected"]; leftOut: number }) {
  return (
    <section aria-labelledby="report-affected-heading" className="space-y-4" data-testid="report-affected">
      <h2 id="report-affected-heading" className="text-2xl font-semibold">
        Who is affected
      </h2>
      {leftOut ? (
        <p className="text-sm text-muted-foreground print:hidden" data-testid="affected-left-out">
          {leftOut === 1 ? "1 group that names someone" : `${leftOut} groups that name people`} on the stakeholder map{" "}
          {leftOut === 1 ? "is" : "are"} left out with the map.
        </p>
      ) : null}
      {groups.length === 0 && leftOut ? null : groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No groups recorded yet.{" "}
          <Link href={`/dashboard/changes/${changeId}/affected`} className={`${linkClass} print:hidden`}>
            Record who is affected
          </Link>
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            How much changes for each group, most affected first. This is the project team&apos;s own judgment, not survey answers.
          </p>
          <ScrollTable label="Table of affected groups" className="rounded-xl border bg-card shadow-sm">
            <table className="w-full text-sm">
              <caption className="sr-only">Groups this change affects, how much and what changes most</caption>
              <thead>
                <tr className="border-b bg-secondary/60 text-left">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Group
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    About how many people
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Size of the change
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    What changes most
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={g.group} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-2 min-w-40 text-left font-medium wrap-anywhere">
                      {g.group}
                    </th>
                    <td className="px-4 py-2 text-right tabular-nums">{g.people === null ? "Not recorded" : num(g.people)}</td>
                    <td className="px-4 py-2">{sizeWord(g.size)}</td>
                    <td className="px-4 py-2">{g.most.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </>
      )}
    </section>
  );
}

function standing(m: ReportMeasure) {
  const latest = m.values.at(-1);
  if (!latest) return "No values yet.";
  const now = `Latest: ${withUnit(latest.value, m.unit)} on ${day(latest.date)}.`;
  if (m.target === null) return now;
  return latest.value >= m.target
    ? `${now} Target of ${withUnit(m.target, m.unit)} reached.`
    : `${now} ${withUnit(m.target - latest.value, m.unit)} below the target of ${withUnit(m.target, m.unit)}.`;
}

function AdoptionSection({ measures, markers }: { measures: ReportMeasure[]; markers: { date: string; label: string }[] }) {
  return (
    <section aria-labelledby="report-adoption-heading" className="space-y-6">
      <h2 id="report-adoption-heading" className="text-2xl font-semibold">
        Adoption
      </h2>
      {measures.length === 0 ? <p className="text-sm text-muted-foreground">No adoption measures yet.</p> : null}
      {measures.length && markers.length ? (
        <p className="text-sm text-muted-foreground" data-testid="report-round-dates">
          Readiness rounds, marked on each chart: {markers.map((mk) => `${mk.label} (${day(mk.date)})`).join(", ")}.
        </p>
      ) : null}
      {measures.map((m, n) => (
        <div key={n} className="space-y-3" data-testid="report-measure">
          <h3 className="font-semibold">{m.name}</h3>
          <p className="text-sm">{standing(m)}</p>
          {m.values.length ? (
            <div className="grid gap-4 lg:grid-cols-[3fr_2fr] print:grid-cols-1">
              <div className="print-keep overflow-x-auto rounded-xl border bg-card p-4 shadow-sm print:overflow-visible">
                <TrendChart points={m.values.map((v) => ({ date: v.date, value: v.value }))} target={m.target} markers={markers} unit={m.unit} />
              </div>
              <ScrollTable label={`Values for ${m.name}`} className="rounded-xl border bg-card shadow-sm">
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
              </ScrollTable>
            </div>
          ) : null}
        </div>
      ))}
    </section>
  );
}

function PlanSection({ changeId, plan }: { changeId: string; plan: ChangeReport["plan"] }) {
  return (
    <section aria-labelledby="report-plan-heading" className="space-y-4">
      <h2 id="report-plan-heading" className="text-2xl font-semibold">
        Change plan
      </h2>
      {!plan ? (
        <p className="text-sm text-muted-foreground">
          No plan saved yet.{" "}
          <Link href={`/dashboard/changes/${changeId}/plan`} className={`${linkClass} print:hidden`}>
            Draft and save the change plan
          </Link>
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Last saved {plan.updatedAt.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}.
            {progressSummary(plan.content.items, plan.progress) ? <span data-testid="plan-progress"> {progressSummary(plan.content.items, plan.progress)}.</span> : null}
            {plan.leftOut ? (
              <span className="print:hidden" data-testid="plan-left-out">
                {" "}
                {plan.leftOut === 1 ? "1 action" : `${plan.leftOut} actions`} about the sponsor or someone on the stakeholder map{" "}
                {plan.leftOut === 1 ? "is" : "are"} left out with the map.
              </span>
            ) : null}
          </p>
          {STAGES.map((stage) => {
            const items = plan.content.items.filter((i) => i.stage === stage);
            if (!items.length) return null;
            return (
              <div key={stage} className="space-y-2" data-testid={`report-stage-${stage}`}>
                <h3 className="font-semibold">{STAGE_WORDS[stage]}</h3>
                <ol className="list-decimal space-y-2 pl-6">
                  {items.map((i, n) => (
                    <li key={n} className="print-keep">
                      <span className="font-medium">{i.title}</span>
                      {i.detail ? <span className="block text-sm whitespace-pre-line">{i.detail}</span> : null}
                      {i.owner || i.due || progressWords(plan.progress[i.id ?? ""]) ? (
                        <span className="block text-sm text-muted-foreground">
                          {[i.owner ? `Owner: ${i.owner}` : "", i.due ? `When: ${dueWords(i.due)}` : "", progressWords(plan.progress[i.id ?? ""])].filter(Boolean).join(" · ")}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

function MapSection({ list }: { list: NonNullable<ChangeReport["stakeholders"]> }) {
  return (
    <section aria-labelledby="report-map-heading" className="space-y-4" data-testid="report-map">
      <h2 id="report-map-heading" className="text-2xl font-semibold">
        Stakeholders
      </h2>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">No stakeholders on the map yet.</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Higher up means more influence; further right means more support. The shaded corner, and Focus in the table,
            mark people with high influence who don&apos;t support the change yet.
          </p>
          <StakeholderGrid list={list} />
          <ScrollTable label="Table of stakeholders" className="rounded-xl border bg-card shadow-sm">
            <table className="w-full text-sm">
              <caption className="sr-only">Stakeholders and where they stand</caption>
              <thead>
                <tr className="border-b bg-secondary/60 text-left">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Name or role
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Influence
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Where they stand
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((s, n) => (
                  <tr key={n} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-2 text-left font-medium">
                      {s.name}
                      {s.focus ? <span className="ml-2 inline-block rounded-full bg-brass/25 px-2 py-0.5 text-xs font-normal">Focus</span> : null}
                    </th>
                    <td className="px-4 py-2">{influenceWord(s.influence)}</td>
                    <td className="px-4 py-2">{supportWord(s.support)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </>
      )}
    </section>
  );
}
