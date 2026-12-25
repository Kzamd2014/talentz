import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { PrintPageButton } from "@/components/print-page-button";
import { ScrollTable } from "@/components/scroll-table";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getRoleProfile, listRoleProfiles } from "@/lib/data/role-profiles";
import { isUuid } from "@/lib/ids";
import { levelLabel } from "@/lib/roles/profiles";
import { PlanLive } from "../../plans/plan-forms";
import { AddStepForm, DeleteRoleProfile, LevelGuide, RemoveStep } from "../role-forms";

export async function generateMetadata({ params }: PageProps<"/dashboard/roles/[id]">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const role = isUuid(id) ? await getRoleProfile(getDb(), practitioner.orgId, id) : null;
  return { title: `${role?.title ?? "Role"} · Talentz` };
}

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const outline = "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring";

export default function RoleProfilePage({ params }: PageProps<"/dashboard/roles/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <RoleProfile params={params} />
    </Suspense>
  );
}

async function RoleProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const db = getDb();
  const [role, all] = await Promise.all([getRoleProfile(db, practitioner.orgId, id), listRoleProfiles(db, practitioner.orgId)]);
  if (!role) notFound();
  const taken = new Set([role.id, ...role.next.map((r) => r.id)]);
  const open = all.filter((r) => !taken.has(r.id));
  return (
    <div className="space-y-8">
      <PlanLive />
      <div className="space-y-3">
        <BackLink href="/dashboard/roles">Roles and career paths</BackLink>
        <h1 className="text-3xl font-semibold">{role.title}</h1>
        {role.family ? <p className="text-sm text-muted-foreground">{role.family}</p> : null}
        {role.summary ? <p className="max-w-2xl whitespace-pre-line">{role.summary}</p> : null}
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          <Button asChild className={outline}>
            <Link href={`/dashboard/roles/${role.id}/edit`}>Edit the role</Link>
          </Button>
          <Button asChild variant="outline" className={outline}>
            <Link href={`/dashboard/roles/new?copy=${role.id}`}>Copy to a new role</Link>
          </Button>
          <Button asChild variant="outline" className={outline}>
            <Link href={`/dashboard/roles/${role.id}/plan`}>Start a development plan</Link>
          </Button>
          <PrintPageButton />
        </div>
      </div>

      <section aria-labelledby="needs-heading" className="space-y-3">
        <h2 id="needs-heading" className="text-xl font-semibold">
          What the role asks for
        </h2>
        <LevelGuide />
        <ScrollTable label={`Table of competencies for ${role.title}`} className="rounded-lg border">
          <table className="w-full text-sm" data-testid="role-competencies">
            <caption className="sr-only">Competencies for {role.title}, with the level needed and what it looks like</caption>
            <thead className="bg-muted/50 text-left">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Competency</th>
                <th scope="col" className="px-4 py-2 font-medium">Level</th>
                <th scope="col" className="px-4 py-2 font-medium">What it looks like</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {role.competencies.map((c) => (
                <tr key={c.name} className="align-top">
                  <th scope="row" className="px-4 py-2 text-left font-medium">{c.name}</th>
                  <td className="px-4 py-2 whitespace-nowrap">{levelLabel(c.level)}</td>
                  <td className="min-w-56 px-4 py-2 whitespace-pre-line">{c.looksLike || <span className="text-muted-foreground">Not described</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      </section>

      <section aria-labelledby="next-heading" className="space-y-4">
        <h2 id="next-heading" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring">
          Where it can lead
        </h2>
        {role.next.length ? (
          <ul className="space-y-3" data-testid="next-roles">
            {role.next.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-3 shadow-sm">
                <Link href={`/dashboard/roles/${r.id}`} className={`text-sm font-medium ${linkClass}`}>
                  {r.title}
                </Link>
                <div className="flex flex-wrap items-center gap-4 print:hidden">
                  <Link href={`/dashboard/roles/compare?from=${role.id}&to=${r.id}`} className={`text-sm ${linkClass}`}>
                    See what changes<span className="sr-only"> from {role.title} to {r.title}</span>
                  </Link>
                  <RemoveStep fromId={role.id} toId={r.id} title={r.title} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">No next role set yet.</p>
        )}
        {role.from.length ? (
          <p className="text-sm" data-testid="from-roles">
            People can come here from{" "}
            {role.from.map((r, i) => (
              <span key={r.id}>
                {i ? ", " : ""}
                <Link href={`/dashboard/roles/${r.id}`} className={linkClass}>
                  {r.title}
                </Link>
              </span>
            ))}
            .
          </p>
        ) : null}
        <div className="print:hidden">
          {all.length > 1 ? (
            <AddStepForm fromId={role.id} roles={open.map((r) => ({ id: r.id, label: r.family ? `${r.title} (${r.family})` : r.title }))} />
          ) : (
            <p className="text-sm text-muted-foreground">Add another role to say where this one can lead.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="delete-heading" className="space-y-3 print:hidden">
        <h2 id="delete-heading" className="text-xl font-semibold">
          Delete
        </h2>
        <DeleteRoleProfile profileId={role.id} title={role.title} />
      </section>
    </div>
  );
}
