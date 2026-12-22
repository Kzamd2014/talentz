import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { type Grouping360, type Reason, type Row360, getFairness360 } from "@/lib/data/fairness-360";
import { logFairnessView } from "@/lib/data/fairness-check";
import { isUuid } from "@/lib/ids";

export const metadata: Metadata = { title: "360 fairness check · Talentz" };

const printedOn = () => new Date().toLocaleDateString("en", { dateStyle: "long" });

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

// Wording approved by Kelly on Dec 22, 2026 (/mnt/project-files/release-5/fairness-flag-wording-draft.md).
const RULE =
  'We show "Worth a look" only when the gap is at least 0.5 on the 1 to 5 scale and both groups have at least 8 people rated. Smaller gaps, or gaps between smaller groups, can easily happen by chance.';
const EXPLAIN =
  "A gap isn't proof that anyone was treated unfairly. It can come from differences in role, time in the job, who the raters were, or how many people were rated. It can also point to bias in how people are rated or in who gets chances to show what they can do. Look at the details and talk it through before drawing conclusions.";
const NOTHING_FLAGGED = "No gaps big enough to flag. Smaller differences are in the table.";

const one = (n: number) => Math.abs(n).toFixed(1);
const direction = (n: number) => (Math.round(Math.abs(n) * 10) === 0 ? "the same" : `${one(n)} ${n > 0 ? "higher" : "lower"}`);

function scoreFlag(r: Row360) {
  return `People in ${r.group} were rated ${one(r.gap)} ${r.gap > 0 ? "higher" : "lower"} on average than everyone else (${r.value.toFixed(1)} compared with ${r.rest.toFixed(1)}).`;
}

function selfFlag(r: Row360) {
  const own = Math.round(Math.abs(r.value) * 10) === 0 ? "the same as their raters did" : `${direction(r.value)} than their raters did`;
  return `People in ${r.group} rated themselves ${own}, compared with ${direction(r.rest)} for everyone else.`;
}

export default function Fairness360Page({ searchParams }: PageProps<"/dashboard/feedback/fairness">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Fairness360 searchParams={searchParams} />
    </Suspense>
  );
}

async function Fairness360({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const practitioner = await requirePractitioner();
  const cohortId = typeof query.cohort === "string" && query.cohort ? query.cohort : null;
  if (cohortId && !isUuid(cohortId)) notFound();
  const db = getDb();
  const check = await getFairness360(db, practitioner.orgId, cohortId);
  if (!check) notFound();
  await logFairnessView(db, practitioner, check.scope ? check.scope.name : "the whole organization", new Date(), "fairness_360_viewed");
  const anyRows = check.groupings.some((g) => g.score || g.selfGap);

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <Link href={check.scope ? `/dashboard/feedback/cohorts/${check.scope.cohortId}` : "/dashboard/feedback"} className={`text-sm print:hidden ${linkClass}`}>
          Back to {check.scope ? check.scope.name : "360 feedback"}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-semibold">360 fairness check: {check.scope ? check.scope.name : "whole organization"}</h1>
          {anyRows ? <PrintPageButton label="Print or save as PDF" /> : null}
        </div>
        <p className="hidden text-sm print:block" data-testid="print-note">
          Fairness summary printed from Talentz on {printedOn()}. For the meeting only: it has no share link. Groups of fewer than 5 are
          combined and nobody is named.
        </p>
        <p className="max-w-prose text-muted-foreground">
          For each way of grouping the people rated, this compares their average 360 score from all raters, and the gap between how they rated
          themselves and how their raters did, with everyone else. It uses each person&apos;s latest finished 360 with a report.
        </p>
        <p className="max-w-prose text-sm text-muted-foreground">
          Groups of fewer than 5 people are combined into Other, and nobody is named. Only practitioners and owners can see this page. Opening
          it is noted in the activity record.
        </p>
      </div>

      <section aria-labelledby="rule-heading" className="space-y-2 rounded-xl border bg-card p-5">
        <h2 id="rule-heading" className="font-semibold">
          How flags work
        </h2>
        <p className="max-w-prose text-sm">{RULE}</p>
      </section>

      <p data-testid="fairness-360-summary">
        {check.people === 1 ? "1 person has" : `${check.people} people have`} a finished 360 with a report
        {check.selfRated ? `, and ${check.selfRated} of them rated themselves` : ""}.
      </p>
      {!anyRows ? (
        <p data-testid="fairness-360-empty" className="rounded-xl border bg-card p-5">
          Nothing can be compared yet. Each group needs at least 5 people with a finished 360 (8 to be flagged), and there must be at least two groups.
        </p>
      ) : null}

      {check.groupings.map((g, i) => (
        <Grouping key={`${g.kind}-${g.name}`} grouping={g} headingId={`fairness-360-${i}`} />
      ))}
    </div>
  );
}

function reasonText(reason: Reason | null, g: Grouping360) {
  if (reason === "none-recorded") return `No ${g.kind === "field" ? `${g.name} values` : `${g.name.toLowerCase()}s`} are recorded for these people yet.`;
  if (reason === "held-back")
    return "Held back for now: together with figures already shown, these groups could point to a few people's 360s. They show again once more 360s finish.";
  return "The groups are too small to compare without pointing to a few people.";
}

function Grouping({ grouping: g, headingId }: { grouping: Grouping360; headingId: string }) {
  const title = `By ${g.kind === "field" ? g.name : g.name.toLowerCase()}`;
  const flags = [...(g.score ?? []).filter((r) => r.flag).map(scoreFlag), ...(g.selfGap ?? []).filter((r) => r.flag).map(selfFlag)];
  const shown = g.score || g.selfGap;
  return (
    <section aria-labelledby={headingId} className="space-y-4" data-testid="fairness-360-grouping">
      <h2 id={headingId} className="text-xl font-semibold">
        {title}
      </h2>
      {shown ? (
        flags.length ? (
          <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-50" data-testid="fairness-flags">
            <h3 className="font-semibold">Worth a look</h3>
            <ul className="list-disc space-y-1 pl-5">
              {flags.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <p className="text-sm">{EXPLAIN}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground" data-testid="fairness-no-flags">
            {NOTHING_FLAGGED}
          </p>
        )
      ) : null}
      <Measure
        title={title}
        label="Average 360 score from all raters"
        headingId={`${headingId}-score`}
        rows={g.score}
        reason={reasonText(g.reason.score, g)}
        format={(n) => n.toFixed(1)}
      />
      <Measure
        title={title}
        label="Self-rating compared with raters (positive means people rated themselves higher than their raters did, negative means lower)"
        headingId={`${headingId}-self`}
        rows={g.selfGap}
        reason={reasonText(g.reason.selfGap, g)}
        format={signed}
      />
    </section>
  );
}

function signed(n: number) {
  const v = Math.round(n * 10) / 10;
  return v > 0 ? `+${v.toFixed(1)}` : v < 0 ? `\u2212${Math.abs(v).toFixed(1)}` : "0.0";
}

function Measure({
  title,
  label,
  headingId,
  rows,
  reason,
  format,
}: {
  title: string;
  label: string;
  headingId: string;
  rows: Row360[] | null;
  reason: string;
  format: (n: number) => string;
}) {
  return (
    <div className="space-y-2">
      <h3 id={headingId} className="font-medium">
        {label}
      </h3>
      {rows ? (
        <div role="region" tabIndex={0} aria-labelledby={headingId} className="overflow-x-auto rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <table className="w-full text-sm">
            <caption className="sr-only">
              {title}, {label.split(" (")[0].toLowerCase()}: for each group, how many people, the group&apos;s figure, everyone else&apos;s, and whether it&apos;s worth a look.
            </caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Group</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">People</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">This group</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Everyone else</th>
                <th scope="col" className="px-4 py-2 font-medium">Worth a look</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.group}>
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {r.other ? "Other (smaller groups combined)" : r.group}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">{r.people}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{format(r.value)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{format(r.rest)}</td>
                  <td className="px-4 py-2">{r.flag ? "Yes" : <span className="text-muted-foreground">No</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{reason}</p>
      )}
    </div>
  );
}
