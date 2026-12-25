"use client";

import { useActionState } from "react";
import { described, FieldError, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LIMITS } from "@/lib/builder/draft";
import { saveTemplateAction, type SaveTemplateState } from "../../../templates/actions";

export function SaveTemplateForm({ assessmentId, name: suggested }: { assessmentId: string; name: string }) {
  const [state, formAction, pending] = useActionState<SaveTemplateState, FormData>(saveTemplateAction.bind(null, assessmentId), {});
  useFormFocus(state, ["name", "description"], "template");
  const name = { id: "template-name", error: state.fieldErrors?.name, hint: "yes" };
  const description = { id: "template-description", error: state.fieldErrors?.description };
  return (
    <div className="space-y-3">
      <form action={formAction} className="max-w-xl space-y-4" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="space-y-1.5">
          <Label htmlFor={name.id}>Template name</Label>
          <Input id={name.id} name="name" required maxLength={LIMITS.name} defaultValue={state.values?.name ?? suggested} {...described(name)} />
          <p id={`${name.id}-hint`} className="text-sm text-muted-foreground">
            Say what it asks about, not who it was for.
          </p>
          <FieldError {...name} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={description.id}>Description (optional)</Label>
          <Textarea
            id={description.id}
            name="description"
            rows={2}
            maxLength={LIMITS.description}
            defaultValue={state.values?.description ?? ""}
            {...described(description)}
          />
          <FieldError {...description} />
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : "Save to your templates"}
        </Button>
      </form>
      <Status id="template-status" error={state.error} />
    </div>
  );
}
