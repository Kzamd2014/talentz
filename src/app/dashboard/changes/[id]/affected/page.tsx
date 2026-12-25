import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { ScrollTable } from "@/components/scroll-table";
import { getDb } from "@/db";
import { ASPECTS, IMPACT_LIMITS, overallSize, sizeWord } from "@/lib/affected/validate";
import { requirePractitioner } from "@/lib/auth/session";
import { type ChangeImpact, listImpacts } from "@/lib/data/change-impacts";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { cn } from "@/lib/utils";
import { createImpactAction } from "./actions";
import { ImpactForm } from "./impact-form";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/affected">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Who is affected · ${change.name} · Talentz` : "Who is affected · Talentz" };
}

export default function AffectedPage({ params, searchParams }: PageProps<"/dashboard/changes/[id]/affected">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Affected params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const sizeClass = (n: number) => (n === 3 ? "bg-brass/40" : n === 2 ? "bg-brass/20" : "");
const people = (n: number) => `About ${n.toLocaleString("en")} ${n === 1 ? "person" : "people"}`;
const DONE = { saved: "Changes saved.", removed: "Group removed." } as const;

async function Affected({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { done, group } = await searchParams;
  const doneMessage = done === "saved" || done === "removed" ? DONE[done] : "";
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, view] = await Promise.all([getChange(db, practitioner.orgId, id), listImpacts(db, practitioner.orgId, id)]);
  if (!change || !view) notFound();
  const { impacts, missing } = view;
  const forGroup = typeof group === "string" ? group.slice(0, IMPACT_LIMITS.group) : "";
  const noted = impacts.filter((i) => i.before || i.after);

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <BackLink href={`/dashboard/changes/${id}`}>{change.name}</BackLink>
        <h1 id="affected-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
          Who is affected: {change.name}
        </h1>
        {doneMessage ? <FocusOnMount id="affected-heading" /> : null}
        <p className="max-w-2xl text-sm text-muted-foreground">
          Record what changes for each group and how much. It shows who needs the most help, and adds the size of each change to{" "}
          <Link href="/dashboard/changes/load" className={linkClass}>
            change load
          </Link>
          . The{" "}
          <Link href={`/dashboard/changes/${id}/report`} className={linkClass}>
            change report
          </Link>{" "}
          for leaders lists these groups and sizes, without your notes. This is your own judgment; nothing here comes from survey answers.
        </p>
        <p role="status" className="text-sm font-medium" data-testid="affected-done">
          {doneMessage}
        </p>
      </header>

      <section aria-labelledby="groups-heading" className="space-y-4">
        <h2 id="groups-heading" className="text-xl font-semibold">
          Impact by group
        </h2>
        {impacts.length ? <ImpactTable changeId={id} impacts={impacts} /> : <p className="text-sm text-muted-foreground">No groups recorded yet.</p>}
        {missing.length ? (
          <div className="space-y-2" data-testid="missing-groups">
            <p className="text-sm">On the stakeholder map or invited to this change&apos;s surveys, with nothing recorded yet:</p>
            <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              {missing.map((name) => (
                <li key={name}>
                  <Link href={`/dashboard/changes/${id}/affected?group=${encodeURIComponent(name)}#add-heading`} className={linkClass}>
                    <span className="sr-only">Record </span>
                    {name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {noted.length ? (
        <section aria-labelledby="notes-heading" className="space-y-4">
          <h2 id="notes-heading" className="text-xl font-semibold">
            Today and after
          </h2>
          <ul className="grid gap-4 lg:grid-cols-2" data-testid="before-after">
            {noted.map((i) => (
              <li key={i.id} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
                <h3 className="font-semibold">{i.group}</h3>
                <dl className="space-y-2 text-sm">
                  {i.before ? (
                    <div>
                      <dt className="text-muted-foreground">Today</dt>
                      <dd className="whitespace-pre-line">{i.before}</dd>
                    </div>
                  ) : null}
                  {i.after ? (
                    <div>
                      <dt className="text-muted-foreground">After the change</dt>
                      <dd className="whitespace-pre-line">{i.after}</dd>
                    </div>
                  ) : null}
                </dl>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="add-heading" className="max-w-3xl space-y-4 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="add-heading" className="scroll-mt-6 text-lg font-semibold">
          Add a group
        </h2>
        {forGroup && !doneMessage ? <FocusOnMount key={forGroup} id="affected-group" /> : null}
        <ImpactForm key={forGroup} action={createImpactAction.bind(null, id)} values={{ group: forGroup }} submitLabel="Add group" />
      </section>
    </div>
  );
}

function ImpactTable({ changeId, impacts }: { changeId: string; impacts: ChangeImpact[] }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">Overall is the biggest change in the row. Most affected first.</p>
      <ScrollTable label="Table of impact by group" className="relative rounded-xl border bg-card shadow-sm">
        <table className="w-full text-sm" data-testid="impact-table">
          <caption className="sr-only">How much changes for each group, most affected first</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left align-bottom">
              <th scope="col" className="px-4 py-2 font-medium">
                Group
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Overall
              </th>
              {ASPECTS.map((a) => (
                <th key={a.key} scope="col" className="px-3 py-2 font-medium">
                  {a.label}
                </th>
              ))}
              <th scope="col" className="px-4 py-2 font-medium">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {impacts.map((i) => {
              const overall = overallSize(i.sizes);
              return (
                <tr key={i.id} className="border-b align-top last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-medium">
                    {i.group}
                    {i.people ? <span className="block text-xs font-normal text-muted-foreground">{people(i.people)}</span> : null}
                  </th>
                  <td className={cn("px-3 py-2 font-medium", sizeClass(overall))}>{sizeWord(overall)}</td>
                  {ASPECTS.map((a) => {
                    const size = i.sizes[a.key] ?? 0;
                    return (
                      <td key={a.key} className={cn("px-3 py-2", size ? sizeClass(size) : "text-muted-foreground")}>
                        {sizeWord(size)}
                      </td>
                    );
                  })}
                  <td className="px-4 py-2 text-right">
                    <Link href={`/dashboard/changes/${changeId}/affected/${i.id}/edit`} className={linkClass}>
                      Edit<span className="sr-only"> {i.group}</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollTable>
    </>
  );
}
