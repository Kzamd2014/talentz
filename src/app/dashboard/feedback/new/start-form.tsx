"use client";

import { useActionState } from "react";
import { described, FieldError, selectClass, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { start360Action, type Start360State } from "../actions";

export function Start360Form({
  people,
  templates,
  defaultTemplate,
  defaultPerson,
}: {
  people: { id: string; label: string }[];
  templates: { id: string; name: string; description: string | null }[];
  defaultTemplate: string;
  defaultPerson: string;
}) {
  const [state, formAction, pending] = useActionState<Start360State, FormData>(start360Action, {});
  useFormFocus(state, ["person", "template"], "start360");
  const person = { id: "start360-person", error: state.fieldErrors?.person };
  const set = { id: "start360-template", error: state.fieldErrors?.template, hint: "Statements name the person, for example \"Kim listens to concerns before responding.\"" };
  return (
    <form action={formAction} className="max-w-xl space-y-5" noValidate>
      <div className="space-y-1.5">
        <Label htmlFor={person.id}>Who is it for?</Label>
        <select id={person.id} name="person" defaultValue={defaultPerson} className={selectClass} {...described(person)}>
          <option value="">Choose a person</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <FieldError {...person} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={set.id}>Competency set</Label>
        <select id={set.id} name="template" defaultValue={defaultTemplate} className={selectClass} {...described(set)}>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <p id={`${set.id}-hint`} className="text-sm text-muted-foreground">
          {set.hint}
        </p>
        <FieldError {...set} />
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Starting…" : "Start the 360"}
      </Button>
    </form>
  );
}
