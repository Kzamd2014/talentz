import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getMeasure } from "@/lib/data/adoption";
import { isUuid } from "@/lib/ids";
import { updateMeasureAction } from "../../actions";
import { DeleteMeasureButton, MeasureForm } from "../../adoption-forms";

export const metadata: Metadata = { title: "Edit measure · Talentz" };

export default function EditMeasurePage({ params }: PageProps<"/dashboard/changes/[id]/adoption/[mid]/edit">) {
  return (
    <div className="max-w-3xl space-y-6">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}

async function Edit({ params }: { params: Promise<{ id: string; mid: string }> }) {
  const { id, mid } = await params;
  const practitioner = await requirePractitioner();
  if (!isUuid(id) || !isUuid(mid)) notFound();
  const m = await getMeasure(getDb(), practitioner.orgId, id, mid);
  if (!m) notFound();
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <Link
          href={`/dashboard/changes/${id}/adoption`}
          className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span aria-hidden="true">← </span>Adoption
        </Link>
      </p>
      <h1 className="text-3xl font-semibold">Edit {m.name}</h1>
      <MeasureForm
        action={updateMeasureAction.bind(null, id, mid)}
        values={{ name: m.name, unit: m.unit ?? "", target: m.target === null ? "" : String(m.target) }}
        submitLabel="Save changes"
        idPrefix="edit"
      />
      <section aria-labelledby="delete-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="delete-heading" className="text-lg font-semibold">
          Delete this measure
        </h2>
        <DeleteMeasureButton changeId={id} measureId={mid} name={m.name} />
      </section>
    </>
  );
}
