"use client";

import { useActionState } from "react";
import { described, FieldError, type Field, selectClass, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LEVELS } from "@/lib/dev-plans/validate";
import { addManagerNoteAction, type ManagerNoteState, type ManagerPlanState, setManagerLevelAction } from "../actions";

/** The manager's own view of where the person is on a goal. */
export function ManagerLevelForm({ planId, goalId, competency, value }: { planId: string; goalId: string; competency: string; value: number | null }) {
  const [state, formAction, pending] = useActionState<ManagerPlanState, FormData>(setManagerLevelAction.bind(null, planId, goalId), {});
  const id = `manager-level-${goalId}`;
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <div className="space-y-2">
        <Label htmlFor={id}>
          Your view of where they are now<span className="sr-only"> on {competency}</span>
        </Label>
        <select id={id} name="managerLevel" defaultValue={value ? String(value) : ""} aria-describedby="scale-hint" className={`${selectClass} w-48`}>
          <option value="">Not given</option>
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l} of 5
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : "Save my view"}
        <span className="sr-only"> on {competency}</span>
      </Button>
      <p role="status" className="w-full text-sm" data-testid={`${id}-status`}>
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}

export function ManagerNoteForm({ planId }: { planId: string }) {
  const [state, formAction, pending] = useActionState<ManagerNoteState, FormData>(addManagerNoteAction.bind(null, planId), {});
  useFormFocus(state, ["text"], "manager-note");
  const field: Field = { id: "manager-note-text", error: state.fieldErrors?.text, hint: "yes" };
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-3" noValidate key={state.text ?? "note"}>
        <div className="space-y-2">
          <Label htmlFor={field.id}>Add a check-in note</Label>
          <Textarea id={field.id} name="text" rows={3} maxLength={2000} defaultValue={state.text ?? ""} {...described(field)} />
          <p id={`${field.id}-hint`} className="text-xs text-muted-foreground">
            The person and the people team can read it. It shows as from you.
          </p>
          <FieldError {...field} />
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Adding…" : "Add note"}
        </Button>
      </form>
      <Status id="manager-note-status" error={state.error} message={state.message} />
    </div>
  );
}
