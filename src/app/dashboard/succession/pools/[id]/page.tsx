import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { ListFinder, ListPages, ListRange } from "@/components/list-finder";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getPool, poolCandidates, type PoolMember } from "@/lib/data/talent-pools";
import { isUuid } from "@/lib/ids";
import { pageOf, type Query } from "@/lib/paging";
import { coverSentence, isThin } from "@/lib/succession/pools";
import { READINESS_LABELS } from "@/lib/succession/readiness";
import { PlanLive } from "../../../plans/plan-forms";
import { AddMemberForm, DeletePool, MemberEditForm, PoolForm, RemoveMember } from "../pool-forms";

export async function generateMetadata({ params }: PageProps<"/dashboard/succession/pools/[id]">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const pool = isUuid(id) ? await getPool(getDb(), practitioner.orgId, id) : null;
  return { title: `${pool?.name ?? "Talent pool"} · Talentz` };
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** Each person has a form, so a page holds few of them. */
const PAGE = 50;
const NEXT_SHOWN = 3;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });

export default function PoolPage({ params, searchParams }: PageProps<"/dashboard/succession/pools/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Pool params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Pool({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [pool, open] = await Promise.all([getPool(db, practitioner.orgId, id), poolCandidates(db, practitioner.orgId, id)]);
  if (!pool) notFound();
  const list = pageOf(pool.members, await searchParams, PAGE, (m) => [m.person, m.team, m.jobTitle, READINESS_LABELS[m.readiness]]);
  const at = { list, path: `/dashboard/succession/pools/${pool.id}` };
  return (
    <div className="space-y-8">
      <PlanLive />
      <div className="space-y-3">
        <BackLink href="/dashboard/succession/pools">Talent pools</BackLink>
        <h1 className="text-3xl font-semibold">{pool.name}</h1>
        {pool.purpose ? <p className="max-w-2xl text-muted-foreground">{pool.purpose}</p> : null}
        <p data-testid="pool-cover">
          <strong className="font-semibold">{isThin(pool.counts, pool.readyAim) ? "Thin." : "Meets the aim."}</strong> {coverSentence(pool.counts, pool.readyAim)}
        </p>
        <PrintPageButton />
      </div>

      <section aria-labelledby="people-heading" className="space-y-4">
        <h2 id="people-heading" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          People in this pool
        </h2>
        <ListFinder {...at} label="Find people" hint="Search by person, team, job title or readiness." />
        <ListRange list={list} />
        {pool.members.length ? (
          <ul className="space-y-4" data-testid="pool-members">
            {list.rows.map((m) => (
              <li key={m.id} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">{m.person}</h3>
                  <span className="text-sm text-muted-foreground">
                    {[m.jobTitle, m.team ?? "No team", READINESS_LABELS[m.readiness]].filter(Boolean).join(" · ")}
                  </span>
                </div>
                <Development member={m} />
                {m.successorFor.length ? (
                  <p className="text-sm">
                    Named successor for{" "}
                    {m.successorFor.map((r, i) => (
                      <span key={r.id}>
                        {i ? ", " : ""}
                        <Link href={`/dashboard/succession/${r.id}`} className={linkClass}>
                          {r.title}
                        </Link>{" "}
                        ({READINESS_LABELS[r.readiness].toLowerCase()})
                      </span>
                    ))}
                  </p>
                ) : null}
                {m.otherPools.length ? (
                  <p className="text-sm">
                    Also in{" "}
                    {m.otherPools.map((p, i) => (
                      <span key={p.id}>
                        {i ? ", " : ""}
                        <Link href={`/dashboard/succession/pools/${p.id}`} className={linkClass}>
                          {p.name}
                        </Link>
                      </span>
                    ))}
                  </p>
                ) : null}
                <div className="print:hidden">
                  <MemberEditForm poolId={pool.id} memberId={m.id} person={m.person} values={{ readiness: m.readiness, note: m.note }} />
                </div>
                {m.note ? <p className="hidden text-sm print:block">{m.note}</p> : null}
                <div className="print:hidden">
                  <RemoveMember memberId={m.id} person={m.person} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">No one yet.</p>
        )}
        <ListPages {...at} label="Pages of people" />
      </section>

      <section aria-labelledby="add-member-heading" className="space-y-4 print:hidden">
        <h2 id="add-member-heading" className="text-xl font-semibold">
          Add someone
        </h2>
        {open.length ? (
          <AddMemberForm poolId={pool.id} people={open.map((p) => ({ id: p.id, label: p.team ? `${p.label} (${p.team})` : p.label }))} />
        ) : (
          <p className="text-sm">
            Everyone on your People list is in this pool.{" "}
            <Link href="/dashboard/people" className={linkClass}>
              Add people
            </Link>
          </p>
        )}
      </section>

      <section aria-labelledby="edit-pool-heading" className="space-y-4 print:hidden">
        <h2 id="edit-pool-heading" className="text-xl font-semibold">
          Edit the pool
        </h2>
        <PoolForm poolId={pool.id} values={{ name: pool.name, purpose: pool.purpose, readyAim: pool.readyAim }} />
        <DeletePool poolId={pool.id} name={pool.name} />
      </section>
    </div>
  );
}

/** What is in the person's open development plans: how much is done, and what comes next. */
function Development({ member: m }: { member: PoolMember }) {
  if (!m.plans.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No open development plan.{" "}
        <Link href="/dashboard/plans" className={`print:hidden ${linkClass}`}>
          Go to plans<span className="sr-only"> to start one for {m.person}</span>
        </Link>
      </p>
    );
  }
  const shown = m.next.slice(0, NEXT_SHOWN);
  return (
    <div className="space-y-1 text-sm">
      <p>
        Development:{" "}
        {m.plans.map((p, i) => (
          <span key={p.id}>
            {i ? ", " : ""}
            <Link href={`/dashboard/plans/${p.id}`} className={linkClass}>
              {p.title}
            </Link>
          </span>
        ))}
        . {m.actions.total ? `${m.actions.done} of ${m.actions.total} actions done${m.actions.overdue ? `, ${m.actions.overdue} overdue` : ""}.` : "No actions yet."}
      </p>
      {shown.length ? (
        <ul className="list-disc space-y-1 pl-5" aria-label={`Next actions for ${m.person}`}>
          {shown.map((a) => (
            <li key={a.id}>
              {a.text}
              {a.dueOn ? <span className="text-muted-foreground"> (by {day(a.dueOn)})</span> : null}
              {a.overdue ? <strong className="font-semibold text-destructive"> · Overdue</strong> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {m.next.length > shown.length ? <p className="text-muted-foreground">{m.next.length - shown.length} more in the plan.</p> : null}
    </div>
  );
}
