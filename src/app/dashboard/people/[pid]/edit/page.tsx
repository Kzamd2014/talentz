import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getPerson, listTeams } from "@/lib/data/people";
import { isUuid } from "@/lib/ids";
import { removePersonAction, updatePersonAction } from "../../actions";
import { ConfirmRemove, PersonForm } from "../../people-forms";

export const metadata: Metadata = { title: "Edit person · Talentz" };

export default function EditPersonPage({ params }: PageProps<"/dashboard/people/[pid]/edit">) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(pid)) notFound();
  const db = getDb();
  const [p, teams] = await Promise.all([getPerson(db, practitioner.orgId, pid), listTeams(db, practitioner.orgId)]);
  if (!p) notFound();
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <Link href="/dashboard/people" className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>People and teams
        </Link>
      </p>
      <h1 className="text-3xl font-semibold">Edit {p.name}</h1>
      <PersonForm
        action={updatePersonAction.bind(null, pid)}
        teams={teams}
        values={{ name: p.name, email: p.email, team: p.teamId ?? "", jobTitle: p.jobTitle ?? "" }}
        submitLabel="Save changes"
        idPrefix="edit"
      />
      <section aria-labelledby="remove-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="remove-heading" className="text-lg font-semibold">
          Remove from the list
        </h2>
        <p className="text-sm text-muted-foreground">
          Removing someone deletes them from the people list and from their team. Survey invitations sent to them are deleted later, as set under How long data is kept in Settings. You can first{" "}
          <a
            href={`/dashboard/people/${pid}/export`}
            download
            className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            download what Talentz holds about them
          </a>{" "}
          to give to them.
        </p>
        <ConfirmRemove
          question={`Remove ${p.name} from the people list? Their details are deleted from the list.`}
          label="Remove from the list"
          confirmLabel="Yes, remove them"
          run={removePersonAction.bind(null, pid)}
        />
      </section>
    </>
  );
}
