import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/back-link";
import { PageSkeleton } from "@/components/page-skeleton";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { getTraining } from "@/lib/data/training";
import { isUuid } from "@/lib/ids";
import { DeleteTraining, TrainingForm } from "../../training-forms";

export const metadata: Metadata = { title: "Edit training program · Talentz" };

export default function EditTrainingPage({ params }: PageProps<"/dashboard/training/[id]/edit">) {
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
  const training = isUuid(id) ? await getTraining(getDb(), practitioner.orgId, id) : null;
  if (!training) notFound();
  return (
    <div className="space-y-6">
      <BackLink href={`/dashboard/training/${id}`}>{training.name}</BackLink>
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">Edit training program</h1>
        <p className="text-sm text-muted-foreground">Surveys you have already set up keep their names.</p>
      </div>
      <TrainingForm id={id} values={training} />
      <section aria-labelledby="delete-heading" className="space-y-3 rounded-xl border p-5">
        <h2 id="delete-heading" className="text-lg font-semibold">
          Delete this program
        </h2>
        <p className="text-sm text-muted-foreground">Its surveys and their results stay under Assessments.</p>
        <DeleteTraining id={id} name={training.name} />
      </section>
    </div>
  );
}
