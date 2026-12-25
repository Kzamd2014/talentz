import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listPools } from "@/lib/data/talent-pools";
import { coverSentence, isThin, poolsSummary } from "@/lib/succession/pools";
import { PoolForm } from "./pool-forms";

export const metadata: Metadata = { title: "Talent pools · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function PoolsPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <Link href="/dashboard/succession" className={`text-sm print:hidden ${linkClass}`}>
          Back to succession
        </Link>
        <h1 className="text-3xl font-semibold">Talent pools</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Group people you are developing for a type of role, such as future team leads, rather than for one job. See how ready each pool is,
          what is in people&apos;s development plans, and which pools are thin. Pools are for planning development and don&apos;t decide
          anything about anyone. Only practitioners and owners see them.
        </p>
        <PrintPageButton />
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Pools />
      </Suspense>
    </div>
  );
}

async function Pools() {
  const practitioner = await requirePractitioner();
  const pools = await listPools(getDb(), practitioner.orgId);
  const summary = poolsSummary(pools);
  return (
    <div className="space-y-8">
      {pools.length ? (
        <section aria-labelledby="pools-heading" className="space-y-3">
          <h2 id="pools-heading" className="text-xl font-semibold">
            Your pools
          </h2>
          <p className="text-sm" data-testid="pools-summary">
            {summary.pools} {summary.pools === 1 ? "pool" : "pools"}, {summary.thin} thin. A pool is thin when fewer people are ready now than
            you are aiming for. Someone in two pools counts in both.
          </p>
          <ul className="grid gap-4 lg:grid-cols-2" data-testid="pools">
            {pools.map((p) => (
              <li key={p.id} className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">
                    <Link href={`/dashboard/succession/pools/${p.id}`} className={linkClass}>
                      {p.name}
                    </Link>
                  </h3>
                  <span className="rounded-md border px-2 py-0.5 text-sm font-medium">{isThin(p.counts, p.readyAim) ? "Thin" : "Meets the aim"}</span>
                </div>
                {p.purpose ? <p className="text-sm text-muted-foreground">{p.purpose}</p> : null}
                <p className="text-sm">{coverSentence(p.counts, p.readyAim)}</p>
                {p.counts.people ? (
                  <dl className="grid grid-cols-3 gap-2 text-sm">
                    {(
                      [
                        ["Ready now", p.counts.ready_now],
                        ["In 1-2 years", p.counts.one_to_two_years],
                        ["In 3+ years", p.counts.three_plus_years],
                      ] as const
                    ).map(([label, n]) => (
                      <div key={label}>
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="text-lg font-semibold tabular-nums">{n}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {p.counts.people ? (
                  <p className="text-sm text-muted-foreground">
                    Development: {p.actions.total ? `${p.actions.done} of ${p.actions.total} actions done` : "no actions planned yet"}
                    {p.actions.overdue ? `, ${p.actions.overdue} overdue` : ""}.{" "}
                    {p.withoutPlan ? `${p.withoutPlan} of ${p.counts.people} without an open development plan.` : "Everyone has an open development plan."}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-sm" data-testid="no-pools">
          No talent pools yet.
        </p>
      )}
      <section aria-labelledby="add-pool-heading" className="space-y-4 print:hidden">
        <h2 id="add-pool-heading" className="text-xl font-semibold">
          Add a pool
        </h2>
        <PoolForm />
      </section>
    </div>
  );
}
