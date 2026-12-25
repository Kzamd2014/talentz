import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { FocusOnMount } from "@/components/focus-on-mount";
import { PageSkeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { CHECK_KINDS, CHECKS, type CheckKind, isCheckKind } from "@/lib/checks/questions";
import { checkGaps, type CheckResult, checkResult, type Level, togetherWords } from "@/lib/checks/result";
import { readChecks, type SavedCheck } from "@/lib/data/change-checks";
import { getSavedChangePlan } from "@/lib/data/change-plan";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { mediumDay, progressWords } from "@/lib/plan/progress";
import { cn } from "@/lib/utils";
import { GapForm } from "./check-controls";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/checks">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Sponsor and risk · ${change.name} · Talentz` : "Sponsor and risk · Talentz" };
}

export default function ChecksPage({ params, searchParams }: PageProps<"/dashboard/changes/[id]/checks">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Checks params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const levelClass = (level: Level) => (level === 2 ? "bg-brass/40" : level === 1 ? "bg-brass/20" : "bg-secondary/60");
const ABOUT: Record<CheckKind, string> = { sponsor: "Sponsor", risk: "Risk" };

async function Checks({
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
  const [change, checks, plan] = await Promise.all([
    getChange(db, practitioner.orgId, id),
    readChecks(db, practitioner.orgId, id),
    getSavedChangePlan(db, practitioner.orgId, id),
  ]);
  if (!change) notFound();

  const results = { sponsor: checks.sponsor ? checkResult("sponsor", checks.sponsor.answers) : null, risk: checks.risk ? checkResult("risk", checks.risk.answers) : null };
  const together = togetherWords(results.sponsor, results.risk);
  const gaps = checkGaps({ sponsor: checks.sponsor?.answers, risk: checks.risk?.answers });
  const planned = new Map((plan?.content.items ?? []).map((i) => [i.id, i]));
  const open = gaps.filter((g) => !planned.has(g.id));
  const inPlan = gaps.filter((g) => planned.has(g.id));
  const saved = isCheckKind(done) && results[done] ? `The ${CHECKS[done].short} was saved. Result: ${results[done].words}.` : "";

  return (
    <div className="space-y-10 wrap-anywhere">
      <header className="space-y-3">
        <BackLink href={`/dashboard/changes/${id}`}>{change.name}</BackLink>
        <h1 id="checks-heading" tabIndex={-1} className="text-3xl font-semibold outline-none">
          Sponsor and risk: {change.name}
        </h1>
        {saved ? <FocusOnMount id="checks-heading" /> : null}
        <p role="status" className="text-sm font-medium empty:hidden" data-testid="checks-done">
          {saved}
        </p>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Two short checks that you fill in yourself, about five minutes together. They show where the change needs more backing and what could trip it up. The results are your own
          judgment, not a validated measure, and nothing here comes from survey answers. Managers and the change report don&apos;t show them.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        {CHECK_KINDS.map((kind) => (
          <CheckCard key={kind} changeId={id} kind={kind} saved={checks[kind]} result={results[kind]} />
        ))}
      </div>

      {together ? (
        <section aria-labelledby="together-heading" className="max-w-3xl space-y-2 rounded-xl border bg-card p-6 shadow-sm">
          <h2 id="together-heading" className="text-xl font-semibold">
            What the two mean together
          </h2>
          <p data-testid="together">{together}</p>
        </section>
      ) : null}

      {results.sponsor || results.risk ? (
        <section aria-labelledby="gaps-heading" className="max-w-3xl space-y-4">
          <h2 id="gaps-heading" className="text-xl font-semibold">
            What to do about it
          </h2>
          {gaps.length === 0 ? <p className="text-sm">No gaps to act on right now.</p> : null}
          {gaps.length > 0 && open.length === 0 ? <p className="text-sm">Every gap has an action in the change plan.</p> : null}
          <GapForm changeId={id} gaps={open} about={ABOUT} />
          {gaps.some((g) => g.kind === "sponsor") ? (
            <p className="text-xs text-muted-foreground">
              Actions about the sponsor are marked in the plan. Managers don&apos;t see them, and the change report leaves them out unless you include the stakeholder map.
            </p>
          ) : null}
          {inPlan.length ? (
            <div className="space-y-2">
              <h3 className="font-medium">
                Already in the{" "}
                <Link href={`/dashboard/changes/${id}/plan`} className={linkClass}>
                  change plan
                </Link>
              </h3>
              <ul className="space-y-1 text-sm" data-testid="gaps-in-plan">
                {inPlan.map((g) => (
                  <li key={g.id}>
                    {planned.get(g.id)!.title}
                    <span className="text-muted-foreground"> · {progressWords(plan?.progress[g.id]) || "Not started"}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function CheckCard({ changeId, kind, saved, result }: { changeId: string; kind: CheckKind; saved: SavedCheck | undefined; result: CheckResult | null }) {
  const check = CHECKS[kind];
  const before = saved?.previous ? checkResult(kind, saved.previous.answers) : null;
  return (
    <section aria-labelledby={`${kind}-heading`} className="flex flex-col gap-4 rounded-xl border bg-card p-6 shadow-sm" data-testid={`check-${kind}`}>
      <h2 id={`${kind}-heading`} className="text-xl font-semibold">
        {check.title}
      </h2>
      {saved && result ? (
        <>
          <div className="space-y-1">
            <p className="font-serif text-2xl" data-testid={`${kind}-result`}>
              {result.words}
            </p>
            <p className="text-sm text-muted-foreground">
              Checked {mediumDay(saved.checkedOn)}.{before ? ` On ${mediumDay(saved.previous!.on)}: ${before.words.toLowerCase()}.` : ""}
              {result.unsure ? ` ${result.unsure} ${result.unsure === 1 ? "answer is" : "answers are"} "Not sure".` : ""}
            </p>
          </div>
          <dl className="space-y-2 text-sm">
            {result.areas.map((a, n) => (
              <div key={a.key} className="flex flex-wrap items-center justify-between gap-2">
                <dt>{a.label}</dt>
                <dd className={cn("rounded-md px-2.5 py-1 font-medium", levelClass(a.level))}>
                  {a.words}
                  {before && before.areas[n].words !== a.words ? <span className="font-normal"> (was {before.areas[n].words.toLowerCase()})</span> : null}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            {kind === "sponsor" ? "The weakest part sets the overall result." : "The highest risk sets the overall result."}
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {kind === "sponsor" ? "Is the senior leader behind this change taking part, building support and giving it what it needs?" : "How big is the change, how have past changes gone, and what else is happening to the same people?"}
        </p>
      )}
      <div className="mt-auto pt-2">
        <Button asChild variant={saved ? "outline" : "default"}>
          <Link href={`/dashboard/changes/${changeId}/checks/${kind}`}>
            {saved ? "Update" : "Start"} the {check.short}
          </Link>
        </Button>
      </div>
    </section>
  );
}
