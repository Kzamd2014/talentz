"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CHANGE_LIMITS } from "@/lib/changes/validate";
import type { ChangeFormState } from "./actions";

type Values = { name: string; description: string | null; startDate: string; goLiveDate: string | null };
type Field = "name" | "description" | "startDate" | "goLiveDate";
const FIELD_IDS: Record<Field, string> = {
  name: "change-name",
  description: "change-description",
  startDate: "change-start",
  goLiveDate: "change-go-live",
};

function FieldError({ field, state }: { field: Field; state: ChangeFormState }) {
  const message = state.fieldErrors?.[field];
  return message ? (
    <p id={`${FIELD_IDS[field]}-error`} className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

export function ChangeForm({
  action,
  values,
  submitLabel,
}: {
  action: (prev: ChangeFormState, form: FormData) => Promise<ChangeFormState>;
  values?: Values;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<ChangeFormState, FormData>(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  // What was typed survives a refused save (React resets the form after an action).
  const shown = state.values ?? {
    name: values?.name ?? "",
    description: values?.description ?? "",
    startDate: values?.startDate ?? "",
    goLiveDate: values?.goLiveDate ?? "",
  };
  const invalid = (field: Field) =>
    state.fieldErrors?.[field] ? { "aria-invalid": true, "aria-describedby": `${FIELD_IDS[field]}-error` } : {};

  // After a refused save, take the reader to the first field to fix.
  useEffect(() => {
    const first = (Object.keys(FIELD_IDS) as Field[]).find((f) => state.fieldErrors?.[f]);
    if (first) document.getElementById(FIELD_IDS[first])?.focus();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="space-y-5" noValidate key={JSON.stringify(state.values ?? null)}>
      <div className="space-y-2">
        <Label htmlFor={FIELD_IDS.name}>Name</Label>
        <Input
          id={FIELD_IDS.name}
          name="name"
          required
          maxLength={CHANGE_LIMITS.name}
          defaultValue={shown.name}
          placeholder="For example: Moving sales to the new CRM"
          {...invalid("name")}
        />
        <FieldError field="name" state={state} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={FIELD_IDS.description}>What is changing (optional)</Label>
        <Textarea
          id={FIELD_IDS.description}
          name="description"
          rows={3}
          maxLength={CHANGE_LIMITS.description}
          defaultValue={shown.description ?? ""}
          {...invalid("description")}
        />
        <FieldError field="description" state={state} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={FIELD_IDS.startDate}>Start date</Label>
          <Input id={FIELD_IDS.startDate} name="startDate" type="date" required defaultValue={shown.startDate} {...invalid("startDate")} />
          <FieldError field="startDate" state={state} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={FIELD_IDS.goLiveDate}>Go-live date (optional)</Label>
          <Input id={FIELD_IDS.goLiveDate} name="goLiveDate" type="date" defaultValue={shown.goLiveDate ?? ""} {...invalid("goLiveDate")} />
          <FieldError field="goLiveDate" state={state} />
        </div>
      </div>
      <p id="change-errors" role="status" className="text-sm text-destructive">
        {state.errors?.length ? `Please fix ${state.errors.length === 1 ? "1 problem" : `${state.errors.length} problems`}: ${state.errors.join(" ")}` : ""}
      </p>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
