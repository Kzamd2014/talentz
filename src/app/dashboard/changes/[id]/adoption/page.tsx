import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FocusOnMount } from "@/components/focus-on-mount";
import { TrendChart, type TrendMarker } from "@/components/report/trend-chart";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listMeasures, type Measure } from "@/lib/data/adoption";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { createMeasureAction } from "./actions";
import { AddValueForm, DeleteValueButton, MeasureForm, PasteValuesForm } from "./adoption-forms";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/adoption">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Adoption · ${change.name} · Talentz` : "Adoption · Talentz" };
}

export default function AdoptionPage({ params, searchParams }: PageProps<"/dashboard/changes/[id]/adoption">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <Adoption params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const DONE = { saved: "Measure saved.", removed: "Measure deleted." } as const;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const num = (n: number) => n.toLocaleString("en", { maximumFractionDigits: 2 });
const withUnit = (n: number, unit: string | null) => (unit === "%" ? `${num(n)}%` : unit ? `${num(n)} ${unit}` : num(n));

/** Where the latest value stands against the target, in words. */
function standing(m: Measure) {
  const latest = m.values.at(-1);
  if (!latest) return "No values yet.";
  const now = `Latest: ${withUnit(latest.value, m.unit)} on ${day(latest.recordedOn)}.`;
  if (m.target === null) return now;
  return latest.value >= m.target
    ? `${now} Target of ${withUnit(m.target, m.unit)} reached.`
    : `${now} ${withUnit(m.target - latest.value, m.unit)} below the target of ${withUnit(m.target, m.unit)}.`;
}

async function Adoption({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { done } = await searchParams;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, measures] = await Promise.all([getChange(db, practitioner.orgId, id), listMeasures(db, practitioner.orgId, id)]);
  if (!change || !measures) notFound();
  const markers: TrendMarker[] = change.assessments.map((a) => ({
    date: a.createdAt.toISOString().slice(0, 10),
    label: a.roundLabel ?? a.name,
  }));

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">
          <Link href="/dashboard" className={linkClass}>
            Dashboard
          </Link>{" "}
          /{" "}
          <Link href={`/dashboard/changes/${id}`} className={linkClass}>
            {change.name}
          </Link>{" "}
          / Adoption
        </p>
        <h1 id="adoption-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
          Adoption: {change.name}
        </h1>
        {done === "saved" || done === "removed" ? <FocusOnMount id="adoption-heading" /> : null}
        <p className="max-w-2xl text-sm text-muted-foreground">
          Track how far the change has been taken up, with a few measures you record over time. Readiness rounds from this
          change are marked on each chart.
        </p>
        <p role="status" className="text-sm font-medium" data-testid="adoption-status">
          {done === "saved" || done === "removed" ? DONE[done] : ""}
        </p>
      </header>

      {measures.length === 0 ? (
        <p className="text-sm text-muted-foreground">No measures yet. Add one below, such as the share of teams using the new process.</p>
      ) : (
        measures.map((m) => <MeasureSection key={m.id} changeId={id} measure={m} markers={markers} />)
      )}

      <section aria-labelledby="add-measure-heading" className="max-w-3xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="add-measure-heading" className="text-lg font-semibold">
          Add a measure
        </h2>
        <MeasureForm action={createMeasureAction.bind(null, id)} submitLabel="Add measure" />
      </section>
    </div>
  );
}

function MeasureSection({ changeId, measure: m, markers }: { changeId: string; measure: Measure; markers: TrendMarker[] }) {
  const headingId = `measure-${m.id}`;
  return (
    <section aria-labelledby={headingId} className="space-y-4" data-testid="measure">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id={headingId} tabIndex={-1} className="text-xl font-semibold outline-none">
          {m.name}
        </h2>
        <Link href={`/dashboard/changes/${changeId}/adoption/${m.id}/edit`} className={`text-sm ${linkClass}`}>
          Edit<span className="sr-only"> {m.name}</span>
        </Link>
      </div>
      <p className="text-sm" data-testid="measure-standing">
        {standing(m)}
      </p>
      {markers.length ? (
        <p className="text-sm text-muted-foreground" data-testid="measure-rounds">
          Readiness rounds: {markers.map((mk) => `${mk.label} (${day(mk.date)})`).join(", ")}.
        </p>
      ) : null}
      <p id={`removed-${m.id}`} role="status" className="text-sm" data-testid="value-removed" />
      {m.values.length ? (
        <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
          <div className="print-keep overflow-x-auto rounded-xl border bg-card p-4 shadow-sm">
            <TrendChart points={m.values.map((v) => ({ date: v.recordedOn, value: v.value }))} target={m.target} markers={markers} unit={m.unit} />
          </div>
          <div
            id={`values-${m.id}`}
            role="region"
            tabIndex={-1}
            aria-label={`Values for ${m.name}`}
            className="overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <table className="w-full text-sm" data-testid="values-table">
              <caption className="sr-only">
                Values for {m.name}, oldest first{m.target !== null ? `, against a target of ${withUnit(m.target, m.unit)}` : ""}
              </caption>
              <thead>
                <tr className="border-b bg-secondary/60 text-left">
                  <th scope="col" className="px-4 py-2 font-medium">Date</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Value</th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {m.values.map((v) => (
                  <tr key={v.id} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-1.5 text-left font-normal">{day(v.recordedOn)}</th>
                    <td className="px-4 py-1.5 text-right tabular-nums">{withUnit(v.value, m.unit)}</td>
                    <td className="px-2 py-1 text-right">
                      <DeleteValueButton changeId={changeId} measureId={m.id} valueId={v.id} label={day(v.recordedOn)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <div className="grid gap-6 rounded-xl border p-4 md:grid-cols-2">
        <AddValueForm changeId={changeId} measureId={m.id} name={m.name} />
        <PasteValuesForm changeId={changeId} measureId={m.id} name={m.name} />
      </div>
    </section>
  );
}
