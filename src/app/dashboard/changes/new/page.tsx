import { BackLink } from "@/components/back-link";
import type { Metadata } from "next";
import { createChangeAction } from "../actions";
import { ChangeForm } from "../change-form";

export const metadata: Metadata = { title: "New change project · Talentz" };

export default function NewChangePage() {
  return (
    <div className="max-w-2xl space-y-6">
      <BackLink href="/dashboard/changes">Change projects</BackLink>
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">New change project</h1>
        <p className="text-sm text-muted-foreground">
          A change project groups the work for one initiative, such as a new system, a restructure or a new way of working. Add
          its assessments (for example a baseline and a check after go-live) to see them on one timeline.
        </p>
      </div>
      <ChangeForm action={createChangeAction} submitLabel="Create change project" />
    </div>
  );
}
