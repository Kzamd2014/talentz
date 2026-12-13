import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getTeam, listManagers } from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import { deleteTeamAction, setTeamManagersAction, updateTeamAction } from "../../../actions";
import { ConfirmRemove, ManagersForm, TeamForm } from "../../../people-forms";

export const metadata: Metadata = { title: "Edit team · Talentz" };

export default function EditTeamPage({ params }: PageProps<"/dashboard/people/teams/[tid]/edit">) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ tid: string }> }) {
  const { tid } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(tid)) notFound();
  const db = getDb();
  const [t, managers] = await Promise.all([getTeam(db, practitioner.orgId, tid), listManagers(db, practitioner.orgId)]);
  if (!t) notFound();
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <Link href="/dashboard/people" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>People and teams
        </Link>
      </p>
      <h1 className="text-3xl font-semibold">Edit {t.name}</h1>
      <TeamForm
        action={updateTeamAction.bind(null, tid)}
        values={{ name: t.name, groupTags: t.groupTags.join(", ") }}
        submitLabel="Save changes"
        idPrefix="edit"
      />
      <section aria-labelledby="managers-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="managers-heading" className="text-lg font-semibold">
          Managers
        </h2>
        {practitioner.role !== "owner" ? (
          <p className="text-sm text-muted-foreground">Only an owner can choose which managers see a team.</p>
        ) : managers.length ? (
          <ManagersForm action={setTeamManagersAction.bind(null, tid)} managers={managers} chosen={t.managerIds} />
        ) : (
          <p className="text-sm" data-testid="no-managers">
            No one in your organization is a manager yet. Invite one from{" "}
            <Link href="/dashboard/settings" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              Settings
            </Link>
            .
          </p>
        )}
      </section>
      <section aria-labelledby="remove-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="remove-heading" className="text-lg font-semibold">
          Delete this team
        </h2>
        <ConfirmRemove
          question={`Delete ${t.name}? Its ${t.people === 1 ? "person stays" : "people stay"} on the list, with no team, and its managers no longer see it.`}
          label="Delete team"
          confirmLabel="Yes, delete it"
          run={deleteTeamAction.bind(null, tid)}
        />
      </section>
    </>
  );
}
