import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { LevelTrack } from "@/components/level-track";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { ScrollTable } from "@/components/scroll-table";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getRoleProfile, listRoleProfiles, type RoleProfileDetail } from "@/lib/data/role-profiles";
import { isUuid } from "@/lib/ids";
import { compareRoles, comparisonSummary, differenceText } from "@/lib/roles/compare";
import { levelLabel } from "@/lib/roles/profiles";
import { LevelGuide } from "../role-forms";

export const metadata: Metadata = { title: "Compare two roles · Talentz" };

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const outline = "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring";
const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
type Search = Promise<Record<string, string | string[] | undefined>>;

export default function ComparePage({ searchParams }: PageProps<"/dashboard/roles/compare">) {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <BackLink href="/dashboard/roles">Roles and career paths</BackLink>
        <h1 className="text-3xl font-semibold">Compare two roles</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">See what one role asks for that another doesn&apos;t. This compares jobs, not people.</p>
      </header>
      <Suspense fallback={<PageSkeleton />}>
        <Compare searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Compare({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const practitioner = await requirePractitioner();
  const db = getDb();
  const pick = async (v: string | string[] | undefined) => (typeof v === "string" && isUuid(v) ? getRoleProfile(db, practitioner.orgId, v) : null);
  const [roles, from, to] = await Promise.all([listRoleProfiles(db, practitioner.orgId), pick(params.from), pick(params.to)]);
  if (roles.length < 2) {
    return (
      <p className="text-sm" data-testid="compare-too-few">
        You need at least two roles to compare.{" "}
        <Link href="/dashboard/roles" className={linkClass}>
          Go to your roles
        </Link>
      </p>
    );
  }
  const asked = params.from !== undefined || params.to !== undefined;
  const problem = !asked
    ? null
    : !from && !to
      ? "Choose two roles from the lists."
      : !from || !to
        ? "Choose the other role to compare."
        : from.id === to.id
          ? "Choose two different roles."
          : null;
  const compared = from && to && !problem;
  const picker = (name: "from" | "to", label: string, chosen: RoleProfileDetail | null) => (
    <div className="space-y-1.5">
      <Label htmlFor={`compare-${name}`}>{label}</Label>
      <select
        // A new choice in the address, such as after a swap, shows in the box.
        key={chosen?.id ?? ""}
        id={`compare-${name}`}
        name={name}
        required
        defaultValue={chosen?.id ?? ""}
        className={selectClass}
        aria-invalid={problem && (name === "to" || !chosen) ? true : undefined}
        aria-describedby={problem ? "compare-status" : undefined}
      >
        <option value="">Choose a role</option>
        {roles.map((r) => (
          <option key={r.id} value={r.id}>
            {r.family ? `${r.title} (${r.family})` : r.title}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <div className="space-y-8">
      <Form action="/dashboard/roles/compare" className="grid max-w-3xl gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end print:hidden">
        {picker("from", "From", from)}
        {picker("to", "To", to)}
        <Button type="submit" className={outline}>
          Compare
        </Button>
      </Form>
      {/* Always here, so a new comparison is read out while focus stays on the button. */}
      <p id="compare-status" role="status" className={compared ? "sr-only" : "text-sm text-destructive"} data-testid="compare-status">
        {problem ?? (compared ? `Showing ${from.title} compared with ${to.title}.` : "")}
      </p>
      {compared ? <Comparison from={from} to={to} /> : null}
    </div>
  );
}

function Comparison({ from, to }: { from: RoleProfileDetail; to: RoleProfileDetail }) {
  const rows = compareRoles(from.competencies, to.competencies);
  const level = (n: number | null) => (n === null ? <span className="text-muted-foreground">Not asked for</span> : levelLabel(n));
  return (
    <section aria-labelledby="comparison-heading" className="space-y-4">
      <h2 id="comparison-heading" className="text-xl font-semibold">
        From {from.title} to {to.title}
      </h2>
      <p className="max-w-2xl" data-testid="comparison-summary">
        {comparisonSummary(rows, from.title, to.title)}
      </p>
      <LevelGuide />
      <p className="text-sm text-muted-foreground">In the pictures, purple steps are in both roles, orange outlines are extra steps, and pale steps are no longer needed.</p>
      <ScrollTable label={`Table comparing ${from.title} and ${to.title}`} className="rounded-lg border">
        <table className="w-full text-sm" data-testid="comparison">
          <caption className="sr-only">
            Competencies in {from.title} and {to.title}, with the level each role asks for
          </caption>
          <thead className="bg-muted/50 text-left">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">Competency</th>
              <th scope="col" className="px-4 py-2 font-medium">{from.title}</th>
              <th scope="col" className="px-4 py-2 font-medium">{to.title}</th>
              <th scope="col" className="px-4 py-2 font-medium">Difference</th>
              <th scope="col" className="px-4 py-2 font-medium">What it looks like</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r.key} className="align-top">
                <th scope="row" className="px-4 py-3 text-left font-medium">{r.name}</th>
                <td className="px-4 py-3 whitespace-nowrap">{level(r.from)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{level(r.to)}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span className="block pb-1 font-medium">{differenceText(r)}</span>
                  <LevelTrack from={r.from} to={r.to} />
                </td>
                <td className="min-w-56 px-4 py-3 whitespace-pre-line">
                  {r.looksLike || <span className="text-muted-foreground">Not described</span>}
                  {r.to === null && r.looksLike ? <span className="text-muted-foreground"> (in {from.title})</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Button asChild className={outline}>
          <Link href={`/dashboard/roles/${to.id}/plan?from=${from.id}`}>Start a development plan</Link>
        </Button>
        <Button asChild variant="outline" className={outline}>
          <Link href={`/dashboard/roles/compare?from=${to.id}&to=${from.id}`}>Swap the roles</Link>
        </Button>
        <PrintPageButton />
      </div>
    </section>
  );
}
