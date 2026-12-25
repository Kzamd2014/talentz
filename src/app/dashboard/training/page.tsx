import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { listTraining } from "@/lib/data/training";
import { PEOPLE_STAGES } from "@/lib/training/stages";

export const metadata: Metadata = { title: "Training · Talentz" };

export default function TrainingPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl space-y-1">
          <h1 className="text-3xl font-semibold">Training</h1>
          <p className="text-muted-foreground">
            See whether a program made a difference at work: ask before it starts, right after it ends and some weeks later.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/training/new">Add a program</Link>
        </Button>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <Programs />
      </Suspense>
    </div>
  );
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

async function Programs() {
  const practitioner = await requirePractitioner();
  const programs = await listTraining(getDb(), practitioner.orgId);
  if (programs.length === 0) {
    return (
      <div className="space-y-3 rounded-xl border bg-card p-6 text-sm shadow-sm" data-testid="no-training">
        <h2 className="text-lg font-semibold">How it works</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-muted-foreground">
          <li>Add a program with its dates.</li>
          <li>Send a short survey before it starts. The questions are ready to use, and you can change them.</li>
          <li>Send the same statements right after it ends, and again about 60 days later.</li>
          <li>See all three side by side. Results show once at least 5 people have answered each survey.</li>
        </ol>
      </div>
    );
  }
  return (
    <ul className="divide-y rounded-xl border bg-card shadow-sm" data-testid="training-list">
      {programs.map((p) => {
        const sent = PEOPLE_STAGES.filter((s) => p.surveys[s] && p.surveys[s]!.status !== "draft").length;
        return (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <Link href={`/dashboard/training/${p.id}`} className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {p.name}
            </Link>
            <span className="text-sm text-muted-foreground">
              {day(p.startsOn)}
              {p.endsOn === p.startsOn ? "" : ` to ${day(p.endsOn)}`} · {sent} of 3 surveys opened
            </span>
          </li>
        );
      })}
    </ul>
  );
}
