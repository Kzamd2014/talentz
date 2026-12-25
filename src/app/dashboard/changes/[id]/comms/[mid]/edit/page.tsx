import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getComm } from "@/lib/data/change-comms";
import { listImpacts } from "@/lib/data/change-impacts";
import { isUuid } from "@/lib/ids";
import { updateCommAction } from "../../actions";
import { CommForm, DeleteCommButton } from "../../comm-controls";

export const metadata: Metadata = { title: "Edit message or training · Talentz" };

export default function EditCommPage({ params }: PageProps<"/dashboard/changes/[id]/comms/[mid]/edit">) {
  return (
    <div className="max-w-3xl space-y-6 wrap-anywhere">
      <Suspense fallback={<PageSkeleton />}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ id: string; mid: string }> }) {
  const { id, mid } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id) || !isUuid(mid)) notFound();
  const db = getDb();
  const [comm, affected] = await Promise.all([getComm(db, practitioner.orgId, id, mid), listImpacts(db, practitioner.orgId, id)]);
  if (!comm || !affected) notFound();
  const { kind, audience, title, sender, channel, onDate, body } = comm;
  return (
    <>
      <BackLink href={`/dashboard/changes/${id}/comms`}>Messages and training</BackLink>
      <h1 className="text-3xl font-semibold">Edit {title}</h1>
      <CommForm
        action={updateCommAction.bind(null, id, mid)}
        values={{ kind, audience, title, sender: sender ?? "", channel: channel ?? "", onDate: onDate ?? "", body: body ?? "" }}
        groups={[...affected.impacts.map((i) => i.group), ...affected.missing]}
        submitLabel="Save changes"
        idPrefix="edit"
      />
      <section aria-labelledby="remove-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="remove-heading" className="text-lg font-semibold">
          Remove from the plan
        </h2>
        <DeleteCommButton changeId={id} commId={mid} title={title} />
      </section>
    </>
  );
}
