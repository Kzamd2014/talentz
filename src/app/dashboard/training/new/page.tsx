import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { TrainingForm } from "../training-forms";

export const metadata: Metadata = { title: "Add a training program · Talentz" };

export default function NewTrainingPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <BackLink href="/dashboard/training">Training</BackLink>
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">Add a training program</h1>
        <p className="text-sm text-muted-foreground">
          Already finished? You can still add it. Without a survey before the program, you will only see what changed after it.
        </p>
      </div>
      <TrainingForm />
    </div>
  );
}
