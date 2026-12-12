"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ADOPTION_LIMITS, type MeasureField } from "@/lib/adoption/validate";
import {
  addValueAction,
  deleteMeasureAction,
  deleteValueAction,
  type MeasureFormState,
  pasteValuesAction,
  type ValueFormState,
} from "./actions";

/** Add or edit a measure. */
export function MeasureForm({
  action,
  values,
  submitLabel,
  idPrefix = "measure",
}: {
  action: (prev: MeasureFormState, form: FormData) => Promise<MeasureFormState>;
  values?: { name: string; unit: string; target: string };
  submitLabel: string;
  idPrefix?: string;
}) {
  const [state, formAction, pending] = useActionState<MeasureFormState, FormData>(action, {});
  const shown = state.values ?? values ?? { name: "", unit: "", target: "" };
  const fieldId = (f: MeasureField) => `${idPrefix}-${f}`;
  const invalid = (f: MeasureField) => (state.fieldErrors?.[f] ? { "aria-invalid": true, "aria-describedby": `${fieldId(f)}-error` } : {});
  const error = (f: MeasureField) =>
    state.fieldErrors?.[f] ? (
      <p id={`${fieldId(f)}-error`} className="text-sm text-destructive">
        {state.fieldErrors[f]}
      </p>
    ) : null;
  useEffect(() => {
    const first = (["name", "unit", "target"] as const).find((f) => state.fieldErrors?.[f]);
    if (first) document.getElementById(fieldId(first))?.focus();
    else if (state.message) document.getElementById(fieldId("name"))?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate key={`${state.saved ?? 0}-${JSON.stringify(state.values ?? null)}`}>
        <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr]">
          <div className="space-y-2">
            <Label htmlFor={fieldId("name")}>What you&apos;ll measure</Label>
            <Input
              id={fieldId("name")}
              name="name"
              required
              maxLength={ADOPTION_LIMITS.name}
              defaultValue={shown.name}
              placeholder="For example: Teams using the new rota"
              {...invalid("name")}
            />
            {error("name")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={fieldId("unit")}>Unit (optional)</Label>
            <Input id={fieldId("unit")} name="unit" maxLength={ADOPTION_LIMITS.unit} defaultValue={shown.unit} placeholder="%" {...invalid("unit")} />
            {error("unit")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={fieldId("target")}>Target (optional)</Label>
            <Input id={fieldId("target")} name="target" inputMode="decimal" defaultValue={shown.target} placeholder="80" {...invalid("target")} />
            {error("target")}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Record figures for a team or the whole organization, never for a named person.</p>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </form>
      <p role="status" className="text-sm" data-testid={`${idPrefix}-status`}>
        {state.errors?.length ? <span className="text-destructive">Please fix: {state.errors.join(" ")}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}

/** Record one value for a measure. */
export function AddValueForm({ changeId, measureId, name }: { changeId: string; measureId: string; name: string }) {
  const [state, formAction, pending] = useActionState<ValueFormState, FormData>(addValueAction.bind(null, changeId, measureId), {});
  const p = `value-${measureId}`;
  const invalid = (f: "recordedOn" | "value") => (state.fieldErrors?.[f] ? { "aria-invalid": true, "aria-describedby": `${p}-${f}-error` } : {});
  const fieldError = (f: "recordedOn" | "value") =>
    state.fieldErrors?.[f] ? (
      <p id={`${p}-${f}-error`} className="text-xs text-destructive">
        {state.fieldErrors[f]}
      </p>
    ) : null;
  useEffect(() => {
    if (state.fieldErrors?.recordedOn) document.getElementById(`${p}-date`)?.focus();
    else if (state.fieldErrors?.value) document.getElementById(`${p}-value`)?.focus();
    else if (state.message) document.getElementById(`${p}-date`)?.focus();
  }, [state, p]);
  const problems = state.fieldErrors ? "Please fix the highlighted field." : state.error;
  return (
    <div className="space-y-2">
      <form action={formAction} className="flex flex-wrap items-start gap-3" noValidate key={`${state.saved ?? 0}-${JSON.stringify(state.typed ?? null)}`}>
        <div className="space-y-1">
          <Label htmlFor={`${p}-date`}>
            Date<span className="sr-only"> for {name}</span>
          </Label>
          <Input id={`${p}-date`} name="recordedOn" type="date" required defaultValue={state.typed?.recordedOn ?? ""} className="w-44" {...invalid("recordedOn")} />
          {fieldError("recordedOn")}
        </div>
        <div className="space-y-1">
          <Label htmlFor={`${p}-value`}>
            Value<span className="sr-only"> for {name}</span>
          </Label>
          <Input id={`${p}-value`} name="value" inputMode="decimal" required defaultValue={state.typed?.value ?? ""} className="w-32" {...invalid("value")} />
          {fieldError("value")}
        </div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Add value"}
          <span className="sr-only"> to {name}</span>
        </Button>
      </form>
      <p id={`${p}-status`} role="status" className="text-sm" data-testid={`${p}-status`}>
        {problems ? <span className="text-destructive">{problems}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}

/** Record many values at once, pasted from a spreadsheet. */
export function PasteValuesForm({ changeId, measureId, name }: { changeId: string; measureId: string; name: string }) {
  const [state, formAction, pending] = useActionState<ValueFormState, FormData>(pasteValuesAction.bind(null, changeId, measureId), {});
  const p = `paste-${measureId}`;
  const failed = Boolean(state.problems?.length || state.error);
  const statusRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failed) document.getElementById(`${p}-csv`)?.focus();
  }, [state, failed, p]);
  return (
    <div className="space-y-2">
      <form action={formAction} className="space-y-2" noValidate key={`${state.saved ?? 0}-${state.typed?.csv ?? ""}`}>
        <Label htmlFor={`${p}-csv`}>
          Paste from a spreadsheet<span className="sr-only"> for {name}</span>
        </Label>
        <p id={`${p}-hint`} className="text-xs text-muted-foreground">
          One line per value: the date as YYYY-MM-DD, then the value, separated by a comma or tab. A heading line is fine.
        </p>
        <Textarea
          id={`${p}-csv`}
          name="csv"
          rows={4}
          defaultValue={state.typed?.csv ?? ""}
          placeholder={"2027-01-15, 20\n2027-02-15, 45"}
          className="font-mono text-sm"
          aria-describedby={failed ? `${p}-hint ${p}-status` : `${p}-hint`}
          aria-invalid={failed || undefined}
        />
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Saving…" : "Save pasted values"}
          <span className="sr-only"> for {name}</span>
        </Button>
      </form>
      <div id={`${p}-status`} ref={statusRef} role="status" className="text-sm" data-testid={`${p}-status`}>
        {state.problems?.length ? (
          <div className="text-destructive">
            <p>Nothing was saved. Fix {state.problems.length === 1 ? "this line" : `these ${state.problems.length} lines`} and try again:</p>
            <ul className="list-disc pl-5">
              {state.problems.map((problem) => (
                <li key={`${problem.line}-${problem.message}`}>{problem.line ? `Line ${problem.line}: ${problem.message}` : problem.message}</li>
              ))}
            </ul>
          </div>
        ) : state.error ? (
          <p className="text-destructive">{state.error}</p>
        ) : (
          (state.message ?? "")
        )}
      </div>
    </div>
  );
}

export function DeleteValueButton({ changeId, measureId, valueId, label }: { changeId: string; measureId: string; valueId: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await deleteValueAction(changeId, measureId, valueId);
            if (result.error) setError(result.error);
            else {
              // The row (and maybe the whole table) is gone: say so, and keep focus on the measure.
              const status = document.getElementById(`removed-${measureId}`);
              if (status) status.textContent = `Removed the value for ${label}.`;
              document.getElementById(`measure-${measureId}`)?.focus();
            }
          })
        }
      >
        Remove<span className="sr-only"> the value for {label}</span>
      </Button>
      {error ? (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </>
  );
}

/** Delete needs a second press, so it can't happen by accident. */
export function DeleteMeasureButton({ changeId, measureId, name }: { changeId: string; measureId: string; name: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const keepRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (asked.current) deleteRef.current?.focus();
    asked.current = asked.current || confirming;
  }, [confirming]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirming ? (
        <>
          <p id="delete-measure-question" className="w-full text-sm font-medium">
            Delete {name}? All its recorded values are deleted too.
          </p>
          <Button
            variant="destructive"
            aria-describedby="delete-measure-question"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await deleteMeasureAction(changeId, measureId);
                if (result?.error) setError(result.error);
              })
            }
          >
            Yes, delete the measure
          </Button>
          <Button ref={keepRef} variant="outline" aria-describedby="delete-measure-question" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </>
      ) : (
        <Button ref={deleteRef} variant="outline" onClick={() => setConfirming(true)}>
          Delete measure
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
