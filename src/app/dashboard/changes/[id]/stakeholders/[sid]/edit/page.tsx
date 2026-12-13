import type { Metadata } from "next";
import { RevealName } from "@/components/reveal-name";
import { revealNameAction } from "../../../../../reveal-actions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getStakeholder } from "@/lib/data/stakeholders";
import { isUuid } from "@/lib/ids";
import { updateStakeholderAction } from "../../actions";
import { DeleteStakeholderButton } from "../../delete-button";
import { StakeholderForm } from "../../stakeholder-form";

export const metadata: Metadata = { title: "Edit stakeholder · Talentz" };

export default function EditStakeholderPage({ params }: PageProps<"/dashboard/changes/[id]/stakeholders/[sid]/edit">) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ id: string; sid: string }> }) {
  const { id, sid } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id) || !isUuid(sid)) notFound();
  const s = await getStakeholder(getDb(), practitioner.orgId, id, sid);
  if (!s) notFound();
  const values = {
    // In pseudonymous mode the page never has the name to fill in.
    name: s.pseudonymous ? "" : s.name,
    group: s.group ?? "",
    notes: s.notes ?? "",
    influence: String(s.influence),
    support: String(s.support),
    action: s.action ?? "",
    actionOwner: s.actionOwner ?? "",
  };
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <Link href={`/dashboard/changes/${id}/stakeholders`} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span aria-hidden="true">← </span>Stakeholder map
        </Link>
      </p>
      <h1 className="text-3xl font-semibold">Edit {s.name}</h1>
      <p className="text-sm text-muted-foreground">A new place on the grid is kept with today&apos;s date, so you can see who has moved.</p>
      {s.pseudonymous && practitioner.role === "owner" ? (
        <p className="text-sm">
          <RevealName code={s.code} reveal={revealNameAction.bind(null, "stakeholder", sid)} />
        </p>
      ) : null}
      <StakeholderForm
        action={updateStakeholderAction.bind(null, id, sid)}
        values={values}
        keepBlankName={s.pseudonymous}
        submitLabel="Save changes"
        idPrefix="edit"
      />
      <section aria-labelledby="remove-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="remove-heading" className="text-lg font-semibold">
          Remove from the map
        </h2>
        <DeleteStakeholderButton changeId={id} stakeholderId={sid} name={s.name} />
      </section>
    </>
  );
}
