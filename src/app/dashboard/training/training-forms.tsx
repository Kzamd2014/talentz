"use client";

import { useActionState, useState, useTransition } from "react";
import { described, FieldError, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_FOLLOW_UP, type Stage, TRAINING_LIMITS, type TrainingInput } from "@/lib/training/stages";
import { ConfirmButton } from "../plans/plan-forms";
import { createTrainingAction, deleteTrainingAction, setUpSurveyAction, type TrainingState, updateTrainingAction } from "./actions";

/** Add or edit a program. Controlled, so a refusal keeps what was typed. */
export function TrainingForm({ id, values }: { id?: string; values?: TrainingInput }) {
  const [state, formAction, pending] = useActionState<TrainingState, FormData>(id ? updateTrainingAction.bind(null, id) : createTrainingAction, {});
  useFormFocus(state, ["name", "goal", "startsOn", "endsOn", "followUpDays"], "training");
  const [v, setV] = useState({
    name: values?.name ?? "",
    goal: values?.goal ?? "",
    startsOn: values?.startsOn ?? "",
    endsOn: values?.endsOn ?? "",
    followUpDays: String(values?.followUpDays ?? DEFAULT_FOLLOW_UP),
  });
  const field = (key: keyof typeof v, hint?: string) => ({ id: `training-${key}`, error: state.fieldErrors?.[key], hint });
  const input = (key: keyof typeof v) => ({
    name: key,
    value: v[key],
    onChange: (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value }),
  });
  const name = field("name", "People see this name in their survey email.");
  const goal = field("goal", "For example: managers hold a monthly one-to-one with each person. Only your organization's practitioners see this.");
  const startsOn = field("startsOn");
  const endsOn = field("endsOn");
  const days = field("followUpDays", "60 days gives people time to use what they learned.");
  return (
    <form action={formAction} className="space-y-5" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-1.5">
        <Label htmlFor={name.id}>Program name</Label>
        <Input id={name.id} maxLength={TRAINING_LIMITS.name} aria-required="true" {...input("name")} {...described(name)} />
        <p id={`${name.id}-hint`} className="text-sm text-muted-foreground">
          {name.hint}
        </p>
        <FieldError {...name} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={goal.id}>What should people do differently afterwards? (optional)</Label>
        <Textarea id={goal.id} rows={3} maxLength={TRAINING_LIMITS.goal} {...input("goal")} {...described(goal)} />
        <p id={`${goal.id}-hint`} className="text-sm text-muted-foreground">
          {goal.hint}
        </p>
        <FieldError {...goal} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={startsOn.id}>Program starts</Label>
          <Input id={startsOn.id} type="date" aria-required="true" {...input("startsOn")} {...described(startsOn)} />
          <FieldError {...startsOn} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={endsOn.id}>Program ends</Label>
          <Input id={endsOn.id} type="date" aria-required="true" {...input("endsOn")} {...described(endsOn)} />
          <FieldError {...endsOn} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={days.id}>Days until the later survey</Label>
        <Input
          id={days.id}
          type="number"
          min={TRAINING_LIMITS.minDays}
          max={TRAINING_LIMITS.maxDays}
          className="w-28"
          aria-required="true"
          {...input("followUpDays")}
          {...described(days)}
        />
        <p id={`${days.id}-hint`} className="text-sm text-muted-foreground">
          {days.hint}
        </p>
        <FieldError {...days} />
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : id ? "Save changes" : "Add the program"}
      </Button>
      <Status id="training-status" error={state.error} />
    </form>
  );
}

export function DeleteTraining({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      id="delete-training"
      question={`Delete ${name}? Its surveys and their results stay, but the before-and-after view goes. This can't be undone.`}
      label="Delete this program"
      confirmLabel="Delete it"
      pendingLabel="Deleting…"
      run={() => deleteTrainingAction(id)}
    />
  );
}

export function SetUpButton({ id, stage, label, primary }: { id: string; stage: Stage; label: string; primary: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="space-y-2 print:hidden">
      <Button
        variant={primary ? "default" : "outline"}
        className="h-auto min-h-9 whitespace-normal"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          setError("");
          start(async () => {
            const result = await setUpSurveyAction(id, stage);
            if (result?.error) setError(result.error);
          });
        }}
      >
        {pending ? "Setting up…" : label}
      </Button>
      <p role="status" className="text-sm text-destructive empty:hidden">
        {error}
      </p>
    </div>
  );
}
