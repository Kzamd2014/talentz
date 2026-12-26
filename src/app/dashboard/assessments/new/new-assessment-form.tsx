"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { ROUND_LABELS } from "@/lib/changes/validate";
import { FIRST_TEMPLATE } from "@/lib/builder/template-order";
import { createAssessmentAction, type CreateState } from "../actions";

type TemplateOption = {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  license: string | null;
  own: boolean;
};

export function NewAssessmentForm({
  templates,
  initial,
  change,
}: {
  templates: TemplateOption[];
  /** The template to start with chosen, when the page was opened from one. */
  initial?: string;
  change?: { id: string; name: string } | null;
}) {
  const [state, formAction, pending] = useActionState<CreateState, FormData>(createAssessmentAction, {});
  const [source, setSource] = useState((templates.find((t) => t.id === initial) ?? templates[0])?.id ?? "blank");
  const options = [
    ...templates.map((t) => ({ value: t.id, title: t.own ? `${t.name} (your organization's)` : t.name, description: t.description, license: t.license, first: !change && t.key === FIRST_TEMPLATE })),
    { value: "blank", title: "Start blank", description: "Write your own sections and questions.", license: null, first: false },
  ];

  return (
    <form action={formAction} className="space-y-6" noValidate>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium">Start from</legend>
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "flex cursor-pointer gap-3 rounded-xl border bg-card p-5 shadow-sm focus-within:outline-hidden focus-within:ring-[3px] focus-within:ring-ring",
              source === o.value && "border-primary",
            )}
          >
            <input
              type="radio"
              name="source"
              value={o.value}
              checked={source === o.value}
              onChange={() => setSource(o.value)}
              aria-labelledby={`source-${o.value}-title`}
              aria-describedby={
                [o.description && `source-${o.value}-about`, o.license && `source-${o.value}-license`].filter(Boolean).join(" ") || undefined
              }
              className="mt-1 size-4 accent-primary"
            />
            <span className="space-y-1">
              <span id={`source-${o.value}-title`} className="block font-medium">
                {o.title}{" "}
                {o.first ? <span className="ml-1 inline-block rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium">Good for a first survey</span> : null}
              </span>
              {o.description ? <span id={`source-${o.value}-about`} className="block text-sm text-muted-foreground">{o.description}</span> : null}
              {o.license ? <span id={`source-${o.value}-license`} className="block text-xs text-muted-foreground">License: {o.license}</span> : null}
            </span>
          </label>
        ))}
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="name">Assessment name</Label>
        <Input
          id="name"
          name="name"
          required
          placeholder="For example: Operations team, spring 2027"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "create-error" : undefined}
        />
      </div>

      {change ? (
        <div className="space-y-2">
          <input type="hidden" name="change" value={change.id} />
          <Label htmlFor="round-label">Label in &ldquo;{change.name}&rdquo; (optional)</Label>
          <Input id="round-label" name="roundLabel" list="new-round-labels" placeholder="Baseline" maxLength={60} aria-describedby="round-label-help" />
          <datalist id="new-round-labels">
            {ROUND_LABELS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
          <p id="round-label-help" className="text-xs text-muted-foreground">
            This assessment will be part of the change {change.name}. A label such as Baseline or After go-live shows where it
            fits on the timeline.
          </p>
        </div>
      ) : null}

      {state.error ? (
        <p id="create-error" role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}

      <Button type="submit" busy={pending}>
        {pending ? "Creating…" : "Create draft"}
      </Button>
    </form>
  );
}
