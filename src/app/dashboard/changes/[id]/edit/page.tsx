import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getChange } from "@/lib/data/changes";
import { isUuid } from "@/lib/ids";
import { updateChangeAction } from "../../actions";
import { ChangeForm } from "../../change-form";
import { DeleteChangeButton } from "../change-controls";
import { PageSkeleton } from "@/components/page-skeleton";
import { BackLink } from "@/components/back-link";

export async function generateMetadata({ params }: PageProps<"/dashboard/changes/[id]/edit">): Promise<Metadata> {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  const change = isUuid(id) ? await getChange(getDb(), practitioner.orgId, id) : null;
  return { title: change ? `Edit ${change.name} · Talentz` : "Edit change project · Talentz" };
}

export default function EditChangePage({ params }: PageProps<"/dashboard/changes/[id]/edit">) {
  return (
    <div className="max-w-2xl space-y-6">
      <Suspense fallback={<PageSkeleton />}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id)) notFound();
  const change = await getChange(getDb(), practitioner.orgId, id);
  if (!change) notFound();
  return (
    <div className="space-y-6">
      <BackLink href={`/dashboard/changes/${id}`}>{change.name}</BackLink>
      <h1 className="text-3xl font-semibold">Edit change project</h1>
      <ChangeForm action={updateChangeAction.bind(null, id)} values={change} submitLabel="Save changes" />
      <section aria-labelledby="delete-heading" className="mt-10 space-y-3 rounded-xl border p-5">
        <h2 id="delete-heading" className="text-lg font-semibold">
          Delete this change
        </h2>
        <p className="text-sm text-muted-foreground">
          Its assessments and their results stay. They just won&apos;t be grouped under this change any more.
        </p>
        <DeleteChangeButton changeId={id} />
      </section>
    </div>
  );
}
