"use client";

import { useActionState } from "react";
import { described, FieldError, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmButton } from "@/app/dashboard/plans/plan-forms";
import { type CohortState, deleteCohortAction, saveCohortAction } from "./actions";

/** Name a cohort and tick the people in it. Used to create one and to edit one. */
export function CohortForm({
  people,
  cohort,
}: {
  people: { id: string; label: string }[];
  cohort?: { id: string; name: string; members: string[] };
}) {
  const [state, formAction, pending] = useActionState<CohortState, FormData>(saveCohortAction, {});
  useFormFocus(state, ["name", "people"], "cohort", { people: "cohort-people-legend" });
  const name = { id: "cohort-name", error: state.fieldErrors?.name, hint: "For example \"Leadership program 2026\"." };
  const peopleError = { id: "cohort-people", error: state.fieldErrors?.people };
  const chosen = new Set(cohort?.members ?? []);
  return (
    <form action={formAction} className="max-w-xl space-y-5" noValidate>
      {cohort ? <input type="hidden" name="cohortId" value={cohort.id} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor={name.id}>Cohort name</Label>
        <Input id={name.id} name="name" defaultValue={cohort?.name ?? ""} maxLength={120} {...described(name)} />
        <p id={`${name.id}-hint`} className="text-sm text-muted-foreground">
          {name.hint}
        </p>
        <FieldError {...name} />
      </div>
      <fieldset className="space-y-2" {...described(peopleError)}>
        <legend id="cohort-people-legend" tabIndex={-1} className="text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-ring">
          People in the cohort
        </legend>
        <p className="text-sm text-muted-foreground">
          The roll-up counts each person&apos;s latest 360 with a report, and shows once 5 or more people have one.
        </p>
        {people.length ? (
          <ul className="max-h-80 space-y-1 overflow-y-auto rounded-md border p-3">
            {people.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" id={`cohort-person-${p.id}`} name="people" value={p.id} defaultChecked={chosen.has(p.id)} className="size-4" />
                <label htmlFor={`cohort-person-${p.id}`}>{p.label}</label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">There is no one on the people list yet.</p>
        )}
        <FieldError {...peopleError} />
      </fieldset>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : cohort ? "Save the cohort" : "Create the cohort"}
      </Button>
      <Status id="cohort-status" error={state.error} />
    </form>
  );
}

export function DeleteCohort({ cohortId, name }: { cohortId: string; name: string }) {
  return (
    <ConfirmButton
      id="delete-cohort"
      question={`Delete ${name}? The people and their 360s stay; only the cohort goes.`}
      label="Delete the cohort"
      confirmLabel="Delete"
      pendingLabel="Deleting…"
      run={() => deleteCohortAction(cohortId)}
    />
  );
}
