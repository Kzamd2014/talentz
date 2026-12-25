import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { ASPECTS } from "@/lib/affected/validate";
import { requirePractitioner } from "@/lib/auth/session";
import { getImpactOnGroup } from "@/lib/data/change-impacts";
import { isUuid } from "@/lib/ids";
import { type ImpactValues, updateImpactAction } from "../../actions";
import { DeleteImpactButton, ImpactForm } from "../../impact-form";

export const metadata: Metadata = { title: "Edit affected group · Talentz" };

export default function EditAffectedPage({ params }: PageProps<"/dashboard/changes/[id]/affected/[aid]/edit">) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ id: string; aid: string }> }) {
  const { id, aid } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id) || !isUuid(aid)) notFound();
  const impact = await getImpactOnGroup(getDb(), practitioner.orgId, id, aid);
  if (!impact) notFound();
  const values: Partial<ImpactValues> = {
    group: impact.group,
    people: impact.people === null ? "" : String(impact.people),
    before: impact.before ?? "",
    after: impact.after ?? "",
    ...Object.fromEntries(ASPECTS.map((a) => [a.key, String(impact.sizes[a.key] ?? 0)])),
  };
  return (
    <>
      <BackLink href={`/dashboard/changes/${id}/affected`}>Who is affected</BackLink>
      <h1 className="text-3xl font-semibold">Edit {impact.group}</h1>
      <ImpactForm action={updateImpactAction.bind(null, id, aid)} values={values} submitLabel="Save changes" idPrefix="edit" />
      <section aria-labelledby="remove-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="remove-heading" className="text-lg font-semibold">
          Remove this group
        </h2>
        <DeleteImpactButton changeId={id} impactId={aid} group={impact.group} />
      </section>
    </>
  );
}
