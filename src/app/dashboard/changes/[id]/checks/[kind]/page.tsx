import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { CHECKS, isCheckKind } from "@/lib/checks/questions";
import { readChecks, riskFacts, type RiskFacts } from "@/lib/data/change-checks";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { CheckForm } from "../check-controls";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/checks/[kind]">): Promise<Metadata> {
  const { kind } = await params;
  return { title: isCheckKind(kind) ? `${CHECKS[kind].title} · Talentz` : "Sponsor and risk · Talentz" };
}

export default function CheckPage({ params }: PageProps<"/dashboard/changes/[id]/checks/[kind]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <FillIn params={params} />
    </Suspense>
  );
}

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** What Talentz already knows, by area. It informs the answers and never fills them in. */
function factWords({ affected, overlaps }: RiskFacts): Record<string, string> {
  return {
    size: affected
      ? `"Who is affected" lists ${affected.groups} ${affected.groups === 1 ? "group" : "groups"} for this change. The biggest impact is ${affected.biggest.toLowerCase()}.`
      : `"Who is affected" has nothing recorded for this change yet.`,
    overlap: overlaps.length
      ? `Running at the same time for some of the same groups: ${list.format(overlaps.map((o) => `${o.name} (${o.groups.join(", ")})`))}.`
      : "Talentz knows of no other change for the same groups at the same time. There may be some that aren't recorded here.",
  };
}

async function FillIn({ params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id) || !isCheckKind(kind)) notFound();
  const db = getDb();
  const [change, checks, facts] = await Promise.all([
    getChange(db, practitioner.orgId, id),
    readChecks(db, practitioner.orgId, id),
    kind === "risk" ? riskFacts(db, practitioner.orgId, id) : null,
  ]);
  if (!change) notFound();
  const check = CHECKS[kind];
  const values = Object.fromEntries(Object.entries(checks[kind]?.answers ?? {}).map(([key, answer]) => [key, String(answer)]));
  return (
    <div className="max-w-3xl space-y-8 wrap-anywhere">
      <header className="space-y-3">
        <BackLink href={`/dashboard/changes/${id}/checks`}>Sponsor and risk</BackLink>
        <h1 className="text-3xl font-semibold">
          {check.title}: {change.name}
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{check.intro}</p>
      </header>
      <CheckForm changeId={id} kind={kind} areas={check.areas} values={values} facts={facts ? factWords(facts) : undefined} />
    </div>
  );
}
