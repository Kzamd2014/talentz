import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FocusOnMount } from "@/components/focus-on-mount";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getChange } from "@/lib/data/changes";
import { listStakeholders, type Stakeholder } from "@/lib/data/stakeholders";
import { isUuid } from "@/lib/ids";
import { INFLUENCE_WORDS, influenceWord, SUPPORT_WORDS, supportWord } from "@/lib/stakeholders/validate";
import { cn } from "@/lib/utils";
import { createStakeholderAction } from "./actions";
import { StakeholderForm } from "./stakeholder-form";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/stakeholders">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Stakeholders · ${change.name} · Talentz` : "Stakeholders · Talentz" };
}

export default function StakeholdersPage({ params, searchParams }: PageProps<"/dashboard/changes/[id]/stakeholders">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <Stakeholders params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const day = (d: Date) => d.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });
const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** High influence and not yet on side: where engagement matters most. */
const isFocus = (s: { influence: number; support: number }) => s.influence >= 4 && s.support <= 2;

function moveText(s: Stakeholder) {
  if (!s.previous) return null;
  const parts = [];
  if (s.previous.support !== s.support) parts.push(`${supportWord(s.previous.support)} to ${supportWord(s.support)}`);
  if (s.previous.influence !== s.influence)
    parts.push(`${influenceWord(s.previous.influence).toLowerCase()} to ${influenceWord(s.influence).toLowerCase()} influence`);
  return `${parts.join(", ")} (${day(s.placedAt)})`;
}

const DONE = { saved: "Changes saved.", removed: "Removed from the map." } as const;

async function Stakeholders({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { done } = await searchParams;
  const doneMessage = done === "saved" || done === "removed" ? DONE[done] : "";
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, list] = await Promise.all([getChange(db, practitioner.orgId, id), listStakeholders(db, practitioner.orgId, id)]);
  if (!change || !list) notFound();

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
          / Stakeholders
        </p>
        <h1 id="map-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
          Stakeholder map: {change.name}
        </h1>
        {doneMessage ? <FocusOnMount id="map-heading" /> : null}
        <p className="max-w-2xl text-sm text-muted-foreground" data-testid="stakeholder-privacy">
          Only practitioners in your organization see this map. It is never shown to the people who answer surveys, and it
          is left out of reports unless you choose to include it.
        </p>
        <p role="status" className="text-sm font-medium" data-testid="map-status">
          {doneMessage}
        </p>
      </header>

      <section aria-labelledby="grid-heading" className="space-y-4">
        <h2 id="grid-heading" className="text-xl font-semibold">
          Influence and support
        </h2>
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">No stakeholders yet. Add the people or roles who can make or break this change.</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Higher up means more influence; further right means more support. The shaded corner holds people with high
              influence who don&apos;t support the change yet; the table marks them Focus. The table below lists the same
              people.
            </p>
            <Grid list={list} />
            <StakeholderTable changeId={id} list={list} />
          </>
        )}
      </section>

      <section aria-labelledby="add-heading" className="max-w-3xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="add-heading" className="text-lg font-semibold">
          Add a stakeholder
        </h2>
        <StakeholderForm action={createStakeholderAction.bind(null, id)} submitLabel="Add to the map" />
      </section>
    </div>
  );
}

/** The grid is a picture of the table below, so screen readers skip it. */
function Grid({ list }: { list: Stakeholder[] }) {
  const levels = [5, 4, 3, 2, 1];
  return (
    <div aria-hidden="true" className="print-keep overflow-x-auto rounded-xl border bg-card p-4 shadow-sm" data-testid="stakeholder-grid">
      <div className="grid min-w-[40rem] grid-cols-[6rem_repeat(5,minmax(0,1fr))] gap-1 text-xs">
        {levels.map((influence) => (
          <div key={influence} className="contents">
            <div className="flex items-center pr-2 text-right text-muted-foreground">{INFLUENCE_WORDS[influence - 1]}</div>
            {[1, 2, 3, 4, 5].map((support) => (
              <div
                key={support}
                className={cn(
                  "flex min-h-16 flex-wrap content-start gap-1 rounded-md border p-1.5",
                  isFocus({ influence, support }) ? "border-brass bg-brass/15" : "bg-background",
                )}
              >
                {list
                  .filter((s) => s.influence === influence && s.support === support)
                  .map((s) => (
                    <span key={s.id} className="rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground">
                      {s.name}
                    </span>
                  ))}
              </div>
            ))}
          </div>
        ))}
        <div />
        {SUPPORT_WORDS.map((w) => (
          <div key={w} className="pt-1 text-center text-muted-foreground">
            {w}
          </div>
        ))}
      </div>
      <p className="mt-2 flex justify-between pl-24 text-xs text-muted-foreground">
        <span>Influence ↑</span>
        <span>Support →</span>
      </p>
    </div>
  );
}

function StakeholderTable({ changeId, list }: { changeId: string; list: Stakeholder[] }) {
  return (
    <div role="region" tabIndex={0} aria-label="Table of stakeholders" className="overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      <table className="w-full text-sm" data-testid="stakeholder-table">
        <caption className="sr-only">Stakeholders, most influential first</caption>
        <thead>
          <tr className="border-b bg-secondary/60 text-left">
            <th scope="col" className="px-4 py-2 font-medium">Name or role</th>
            <th scope="col" className="px-4 py-2 font-medium">Influence</th>
            <th scope="col" className="px-4 py-2 font-medium">Where they stand</th>
            <th scope="col" className="px-4 py-2 font-medium">Last move</th>
            <th scope="col" className="px-4 py-2 font-medium">Planned action</th>
            <th scope="col" className="px-4 py-2 font-medium">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {list.map((s) => (
            <tr key={s.id} className="border-b align-top last:border-0">
              <th scope="row" className="px-4 py-2 text-left font-medium">
                {s.name}
                {s.group ? <span className="block text-xs font-normal text-muted-foreground">{s.group}</span> : null}
                {isFocus(s) ? <span className="mt-1 inline-block rounded-full bg-brass/25 px-2 py-0.5 text-xs font-normal">Focus</span> : null}
              </th>
              <td className="px-4 py-2">{influenceWord(s.influence)}</td>
              <td className="px-4 py-2">{supportWord(s.support)}</td>
              <td className="px-4 py-2 text-muted-foreground">{moveText(s) ?? `Placed ${day(s.placedAt)}`}</td>
              <td className="px-4 py-2">
                {s.action ?? <span className="text-muted-foreground">None yet</span>}
                {s.actionOwner ? <span className="block text-xs text-muted-foreground">Owner: {s.actionOwner}</span> : null}
              </td>
              <td className="px-4 py-2 text-right">
                <Link href={`/dashboard/changes/${changeId}/stakeholders/${s.id}/edit`} className={linkClass}>
                  Edit<span className="sr-only"> {s.name}</span>
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
