import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { COMM_KINDS, COMM_LIMITS, KIND_WORDS } from "@/lib/comms/validate";
import { type Comm, getCommsView } from "@/lib/data/change-comms";
import { getChange } from "@/lib/data/changes";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { isUuid } from "@/lib/ids";
import { mediumDay } from "@/lib/plan/progress";
import { cn } from "@/lib/utils";
import { createCommAction } from "./actions";
import { CommForm, DoneButton, SuggestButton } from "./comm-controls";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/comms">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Messages and training · ${change.name} · Talentz` : "Messages and training · Talentz" };
}

export default function CommsPage({ params, searchParams }: PageProps<"/dashboard/changes/[id]/comms">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Comms params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const DONE = { saved: "Changes saved.", removed: "Removed from the plan." } as const;
const monthOf = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" }) : "No date yet";

/** Comms come in date order, so each month is one run. */
function byMonth(comms: Comm[]) {
  const months: { month: string; items: Comm[] }[] = [];
  for (const c of comms) {
    const month = monthOf(c.onDate);
    if (months.at(-1)?.month === month) months.at(-1)!.items.push(c);
    else months.push({ month, items: [c] });
  }
  return months;
}

async function Comms({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { done, group, kind } = await searchParams;
  const doneMessage = done === "saved" || done === "removed" ? DONE[done] : "";
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [change, view] = await Promise.all([getChange(db, practitioner.orgId, id), getCommsView(db, practitioner.orgId, id)]);
  if (!change || !view) notFound();
  const today = isoDay(new Date());
  const { comms } = view;
  const finished = comms.filter((c) => c.doneOn).length;
  const forGroup = typeof group === "string" ? group.slice(0, COMM_LIMITS.audience) : "";
  const forKind = COMM_KINDS.find((k) => k === kind) ?? "message";
  const formKey = `${forKind}-${forGroup}`;

  return (
    <div className="space-y-10 wrap-anywhere">
      <header className="space-y-3">
        <BackLink href={`/dashboard/changes/${id}`}>{change.name}</BackLink>
        <h1 id="comms-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
          Messages and training: {change.name}
        </h1>
        {doneMessage ? <FocusOnMount id="comms-heading" /> : null}
        <p className="max-w-2xl text-sm text-muted-foreground">
          Plan who hears what, from whom and when, and who needs practice. Talentz doesn&apos;t send anything from here. Suggestions come from
          your dates,{" "}
          <Link href={`/dashboard/changes/${id}/affected`} className={linkClass}>
            who is affected
          </Link>{" "}
          and the area everyone together scored lowest in your latest readiness round.
        </p>
        <p role="status" className="text-sm font-medium" data-testid="comms-done">
          {doneMessage}
        </p>
        {comms.length ? <PrintPageButton /> : null}
      </header>

      {view.uncovered.length ? (
        <section aria-labelledby="uncovered-heading" className="space-y-3 rounded-xl border bg-brass/15 p-5" data-testid="uncovered">
          <h2 id="uncovered-heading" className="text-lg font-semibold">
            Groups missing a message or training
          </h2>
          <p className="text-sm">These groups have a medium or large change and still need a message or training of their own. Choose what to add for each one.</p>
          <ul className="space-y-1 text-sm">
            {view.uncovered.map((u) => (
              <li key={u.group}>
                <span className="font-medium">{u.group}</span>:{" "}
                {u.needs.map((need, n) => (
                  <span key={need}>
                    {n ? ", " : ""}
                    <Link href={`/dashboard/changes/${id}/comms?group=${encodeURIComponent(u.group)}&kind=${need}#add-heading`} className={linkClass}>
                      add {need === "message" ? "a message" : "training"}
                      <span className="sr-only"> for {u.group}</span>
                    </Link>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="plan-heading" className="space-y-5">
        <h2 id="plan-heading" className="text-xl font-semibold">
          The plan
        </h2>
        {comms.length ? (
          <p className="text-sm" data-testid="comms-count">
            {finished} of {comms.length} done
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing planned yet. Start with the suggestions, then edit them, or add your own below.</p>
        )}
        <div className="print:hidden">
          <SuggestButton changeId={id} count={view.suggested} first={comms.length === 0} />
        </div>
        {byMonth(comms).map(({ month, items }) => (
          <section key={month} aria-labelledby={`month-${items[0].id}`} className="space-y-3">
            <h3 id={`month-${items[0].id}`} className="font-semibold">
              {month}
            </h3>
            <ul className="space-y-3">
              {items.map((c) => (
                <CommCard key={c.id} changeId={id} comm={c} today={today} />
              ))}
            </ul>
          </section>
        ))}
      </section>

      <section aria-labelledby="add-heading" className="max-w-3xl space-y-4 rounded-xl border bg-card p-6 shadow-sm print:hidden">
        <h2 id="add-heading" className="scroll-mt-6 text-lg font-semibold">
          Add a message or training
        </h2>
        {forGroup && !doneMessage ? <FocusOnMount key={formKey} id="comm-title" /> : null}
        <CommForm key={formKey} action={createCommAction.bind(null, id)} values={{ audience: forGroup, kind: forKind }} groups={view.groups} submitLabel="Add to the plan" />
      </section>
    </div>
  );
}

function CommCard({ changeId, comm: c, today }: { changeId: string; comm: Comm; today: string }) {
  const late = !c.doneOn && c.onDate !== null && c.onDate < today;
  const facts = [`For ${c.audience}`, c.sender ? `From ${c.sender}` : null, c.channel].filter(Boolean).join(" · ");
  const actionClass = cn("text-sm", linkClass);
  return (
    <li className="space-y-3 rounded-xl border bg-card p-4 shadow-sm print:break-inside-avoid" data-testid="comm">
      <div className="space-y-1">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">{KIND_WORDS[c.kind]}</span>
          {c.onDate ? <span>{mediumDay(c.onDate)}</span> : <span className="text-muted-foreground">No date yet</span>}
          {c.doneOn ? <span className="font-medium">Done {mediumDay(c.doneOn)}</span> : null}
          {late ? <span className="font-medium text-destructive">Overdue</span> : null}
        </p>
        <h4 className="font-semibold">{c.title}</h4>
        <p className="text-sm text-muted-foreground">{facts}</p>
      </div>
      {c.body ? (
        <details className="text-sm">
          <summary className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            What it says<span className="sr-only">: {c.title}</span>
          </summary>
          <p className="mt-2 whitespace-pre-line">{c.body}</p>
        </details>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
        <DoneButton changeId={changeId} commId={c.id} title={c.title} done={Boolean(c.doneOn)} />
        <Link href={`/dashboard/changes/${changeId}/comms/${c.id}/edit`} className={actionClass}>
          Edit<span className="sr-only"> {c.title}</span>
        </Link>
        {c.kind === "message" && !c.doneOn ? (
          <Link href={`/dashboard/changes/${changeId}/rehearsal?message=${c.id}`} className={actionClass}>
            Rehearse<span className="sr-only"> {c.title}</span>
          </Link>
        ) : null}
        {c.onDate && !c.doneOn ? (
          <a href={`/dashboard/calendar/comms/${c.id}`} download className={actionClass}>
            Add to calendar<span className="sr-only">: {c.title}</span>
          </a>
        ) : null}
      </div>
    </li>
  );
}
