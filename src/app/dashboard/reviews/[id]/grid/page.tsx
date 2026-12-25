import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { ScrollTable } from "@/components/scroll-table";
import { PLACEMENT_LIMITS } from "@/lib/report/limits";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getGrid, type Grid, type GridPerson } from "@/lib/data/talent-grid";
import { isUuid } from "@/lib/ids";
import { type Box, boxByNumber, GRID_ROWS, MOVEMENT_TEXT, POTENTIAL_MEANING } from "@/lib/reviews/boxes";
import { NextStepButton } from "./next-step-button";

export const metadata: Metadata = { title: "9-box grid · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const cap = (l: string) => l[0].toUpperCase() + l.slice(1);
const levelsText = (b: Box) => `${cap(b.performance)} performance, ${b.potential} potential`;
const current = "aria-[current=page]:font-semibold aria-[current=page]:no-underline";
const when = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

export default function GridPage({ params, searchParams }: PageProps<"/dashboard/reviews/[id]/grid">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <GridView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function GridView({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const notes = query.notes === "1";
  const teamId = typeof query.team === "string" && isUuid(query.team) ? query.team : null;
  const grid = await getGrid(getDb(), practitioner.orgId, id, { teamId, notes });
  if (!grid) notFound();
  const href = (change: { team?: string | null; notes?: boolean }) => {
    const p = new URLSearchParams();
    const t = change.team === undefined ? grid.team?.id : change.team;
    if (t) p.set("team", t);
    if (change.notes ?? notes) p.set("notes", "1");
    const q = p.toString();
    return `/dashboard/reviews/${grid.id}/grid${q ? `?${q}` : ""}`;
  };

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <BackLink href={`/dashboard/reviews/${grid.id}`}>{grid.name}</BackLink>
        <h1 className="text-3xl font-semibold">
          {grid.name}: 9-box grid{grid.team ? `, ${grid.team.name}` : ""}
        </h1>
        <p className="text-muted-foreground" data-testid="grid-summary">
          {when(grid.reviewOn)} · {grid.status === "open" ? "Open, placements may still change" : "Closed"} · {grid.placed} placed
          {grid.notPlaced.length ? `, ${grid.notPlaced.length} not placed` : ""}
        </p>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Performance runs across, potential runs up. Potential means: {POTENTIAL_MEANING.toLowerCase()} A placement describes where someone is at
          this review, not who they are.
        </p>
        <p className="max-w-3xl text-sm text-muted-foreground" data-testid="placement-limits">{PLACEMENT_LIMITS}</p>
        <div className="flex flex-wrap items-center gap-4 print:hidden">
          {grid.teams.length > 1 ? (
            <nav aria-label="Teams" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <Link href={href({ team: null })} className={`inline-block py-1 ${linkClass} ${current}`} aria-current={grid.team ? undefined : "page"}>
                All teams
              </Link>
              {grid.teams.map((t) => (
                <Link key={t.id} href={href({ team: t.id })} className={`inline-block py-1 ${linkClass} ${current}`} aria-current={grid.team?.id === t.id ? "page" : undefined}>
                  {t.name}
                </Link>
              ))}
            </nav>
          ) : null}
          <Link href={href({ notes: !notes })} className={`inline-block py-1 text-sm ${linkClass}`} data-testid="notes-toggle">
            {notes ? "Leave notes out" : "Include notes"}
          </Link>
          <PrintPageButton />
        </div>
        <p className="hidden text-sm print:block">{notes ? "Notes included." : "Notes left out."}</p>
      </div>

      <section aria-labelledby="grid-heading" className="space-y-3">
        <h2 id="grid-heading" className="text-xl font-semibold">
          The grid
        </h2>
        <div className="flex gap-2">
          <div className="hidden w-6 items-center justify-center sm:flex" aria-hidden="true">
            <span className="-rotate-90 whitespace-nowrap text-xs font-medium text-muted-foreground">Potential →</span>
          </div>
          <div className="flex-1 space-y-2">
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3" aria-label="Nine boxes, from high potential at the top and high performance on the right">
              {GRID_ROWS.flat().map((n) => {
                const cell = grid.boxes.find((b) => b.box.box === n)!;
                return (
                  <li key={n} className="break-inside-avoid space-y-2 rounded-lg border bg-card p-3" data-testid={`box-${n}`}>
                    <h3 className="text-sm font-semibold">
                      Box {n}, {cell.box.name}{" "}
                      <span className="font-normal text-muted-foreground">
                        ({cell.people.length} {cell.people.length === 1 ? "person" : "people"})
                      </span>
                    </h3>
                    <p className="text-xs font-medium">{levelsText(cell.box)}</p>
                    <p className="text-xs text-muted-foreground">{cell.box.meaning}</p>
                    {cell.people.length ? (
                      <ul className="space-y-1 text-sm">
                        {cell.people.map((p) => (
                          <li key={p.personId}>
                            {p.person}
                            {p.movement && p.movement !== "same" ? <span className="text-muted-foreground"> · {MOVEMENT_TEXT[p.movement]}</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="hidden text-center text-xs font-medium text-muted-foreground sm:block" aria-hidden="true">
              Performance →
            </p>
          </div>
        </div>
      </section>

      {grid.movement && grid.comparedWith ? (
        <section aria-labelledby="movement-heading" className="space-y-3">
          <h2 id="movement-heading" className="text-xl font-semibold">
            Movement since {grid.comparedWith.name}
          </h2>
          <table className="text-sm" data-testid="movement-summary">
            <caption className="sr-only">How many people moved since {grid.comparedWith.name}</caption>
            <tbody>
              {(["up", "down", "mixed", "same", "new"] as const).map((m) => (
                <tr key={m} className="border-b last:border-0">
                  <th scope="row" className="py-1 pr-6 text-left font-normal">
                    {MOVEMENT_TEXT[m]}
                  </th>
                  <td className="py-1 text-right tabular-nums">{grid.movement![m]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section aria-labelledby="table-heading" className="space-y-3">
        <h2 id="table-heading" className="text-xl font-semibold">
          Everyone, as a table
        </h2>
        <PeopleTable grid={grid} notes={notes} />
        {grid.notPlaced.length ? (
          <p className="text-sm" data-testid="not-placed">
            Not placed yet: {grid.notPlaced.map((p) => p.person).join(", ")}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="steps-heading" className="space-y-3 break-before-page">
        <h2 id="steps-heading" className="text-xl font-semibold">
          Suggested next steps
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">Starting points only: edit the goal with the person before it goes on their plan.</p>
        <dl className="grid gap-3 sm:grid-cols-3">
          {grid.boxes.map(({ box }) => (
            <div key={box.box} className="break-inside-avoid rounded-lg border p-3 text-sm">
              <dt className="font-medium">
                {box.box}. {box.name}
              </dt>
              <dd className="text-muted-foreground">{box.nextStep}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function PeopleTable({ grid, notes }: { grid: Grid; notes: boolean }) {
  const rows: GridPerson[] = grid.boxes.flatMap((b) => b.people);
  if (!rows.length) return <p className="text-sm">No one is placed yet.</p>;
  return (
    <ScrollTable label="Table of placements">
      <table className="w-full text-sm" data-testid="grid-table">
        <caption className="sr-only">Placements by box{grid.team ? ` for ${grid.team.name}` : ""}</caption>
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 pr-3 font-medium">Person</th>
            <th scope="col" className="py-2 pr-3 font-medium">Team</th>
            <th scope="col" className="py-2 pr-3 font-medium">Box</th>
            {grid.comparedWith ? <th scope="col" className="py-2 pr-3 font-medium">Since {grid.comparedWith.name}</th> : null}
            {notes ? <th scope="col" className="py-2 pr-3 font-medium">Note</th> : null}
            <th scope="col" className="py-2 font-medium print:hidden">Next step</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const box = boxByNumber(p.box)!;
            const before = p.previousBox ? boxByNumber(p.previousBox) : null;
            return (
              <tr key={p.personId} className="border-b align-top last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal">{p.person}</th>
                <td className="py-2 pr-3">{p.team ?? "No team"}</td>
                <td className="py-2 pr-3">
                  {box.box}. {box.name}
                </td>
                {grid.comparedWith ? (
                  <td className="py-2 pr-3">
                    {p.movement ? MOVEMENT_TEXT[p.movement] : ""}
                    {before && p.movement !== "same" ? ` (was ${before.box}. ${before.name})` : ""}
                  </td>
                ) : null}
                {notes ? <td className="py-2 pr-3">{p.note}</td> : null}
                <td className="py-2 print:hidden">
                  <NextStepButton reviewId={grid.id} personId={p.personId} person={p.person} hasPlan={p.planId !== null} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </ScrollTable>
  );
}
