"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { FairnessField } from "@/lib/data/fairness-fields";
import {
  addFairnessFieldAction,
  type FairnessFieldState,
  removeFairnessFieldAction,
  updateFairnessChoicesAction,
} from "./actions";

const MAX = 3;

/** After an add or a removal the control that had focus is gone: put focus on the section heading. */
const focusSection = () =>
  setTimeout(() => document.getElementById("fairness-heading")?.focus(), 100);

/** Owners add, change or remove up to three optional fairness fields. */
export function FairnessFieldsForm({ fields }: { fields: FairnessField[] }) {
  const [removed, setRemoved] = useState("");
  return (
    <div className="space-y-6">
      {fields.length ? (
        <ul className="space-y-4" data-testid="fairness-fields">
          {fields.map((f) => (
            <li key={f.id} className="space-y-3 rounded-lg border p-4">
              <h3 className="font-medium">{f.name}</h3>
              <ChoicesForm field={f} />
              <RemoveField
                field={f}
                onRemoved={(m) => {
                  setRemoved(m);
                  focusSection();
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm" data-testid="no-fairness-fields">
          No fairness fields. The fairness check uses team, level and location
          only.
        </p>
      )}
      <p role="status" className="text-sm" data-testid="fairness-removed">
        {removed}
      </p>
      {fields.length < MAX ? (
        <AddField />
      ) : (
        <p className="text-sm">
          You have the most fairness fields allowed ({MAX}). Remove one to add
          another.
        </p>
      )}
    </div>
  );
}

function useFocusOnError(
  state: FairnessFieldState,
  ids: Record<"name" | "choices", string>,
) {
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.fieldErrors?.name) document.getElementById(ids.name)?.focus();
    else if (state.fieldErrors?.choices)
      document.getElementById(ids.choices)?.focus();
  }, [state, ids.name, ids.choices]);
}

function AddField() {
  const [state, formAction, pending] = useActionState<
    FairnessFieldState,
    FormData
  >(addFairnessFieldAction, {});
  useFocusOnError(state, {
    name: "fairness-new-name",
    choices: "fairness-new-choices",
  });
  const added = useRef<object | null>(null);
  useEffect(() => {
    if (added.current === state || !state.ok) return;
    added.current = state;
    focusSection();
  }, [state]);
  const err = (key: "name" | "choices") =>
    state.fieldErrors?.[key] ? (
      <p id={`fairness-new-${key}-error`} className="text-sm text-destructive">
        {state.fieldErrors[key]}
      </p>
    ) : null;
  return (
    <div className="space-y-2">
      <form
        action={formAction}
        className="space-y-4"
        noValidate
        key={JSON.stringify(state.values ?? null) + String(state.ok)}
      >
        <h3 className="font-medium">Add a fairness field</h3>
        <div className="space-y-2">
          <Label htmlFor="fairness-new-name">Field name</Label>
          <Input
            id="fairness-new-name"
            name="name"
            maxLength={40}
            defaultValue={state.ok ? "" : state.values?.name}
            aria-describedby={`fairness-new-name-hint${state.fieldErrors?.name ? " fairness-new-name-error" : ""}`}
            aria-invalid={state.fieldErrors?.name ? true : undefined}
          />
          <p
            id="fairness-new-name-hint"
            className="text-xs text-muted-foreground"
          >
            For example: gender or age band.
          </p>
          {err("name")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="fairness-new-choices">Choices, one per line</Label>
          <Textarea
            id="fairness-new-choices"
            name="choices"
            rows={4}
            defaultValue={state.ok ? "" : state.values?.choices}
            aria-describedby={`fairness-new-choices-hint${state.fieldErrors?.choices ? " fairness-new-choices-error" : ""}`}
            aria-invalid={state.fieldErrors?.choices ? true : undefined}
          />
          <p
            id="fairness-new-choices-hint"
            className="text-xs text-muted-foreground"
          >
            Include a choice such as &quot;Prefer not to say&quot;. For gender,
            include choices beyond man and woman, such as &quot;Another
            gender&quot;.
          </p>
          {err("choices")}
        </div>
        <Button
          type="submit"
          aria-disabled={pending || undefined}
          onClick={(e) => pending && e.preventDefault()}
        >
          {pending ? "Adding…" : "Add fairness field"}
        </Button>
      </form>
      <p
        role="status"
        className={state.error ? "text-sm text-destructive" : "text-sm"}
        data-testid="fairness-added"
      >
        {state.error ??
          state.message ??
          (state.fieldErrors ? "Not added. Check the highlighted fields." : "")}
      </p>
    </div>
  );
}

function ChoicesForm({ field }: { field: FairnessField }) {
  const [state, formAction, pending] = useActionState<
    FairnessFieldState,
    FormData
  >(updateFairnessChoicesAction.bind(null, field.id), {});
  const id = `fairness-${field.id}-choices`;
  useFocusOnError(state, { name: id, choices: id });
  return (
    <div className="space-y-2">
      <form
        action={formAction}
        className="space-y-2"
        noValidate
        key={JSON.stringify(state.values ?? null)}
      >
        <Label htmlFor={id}>Choices for {field.name}, one per line</Label>
        <Textarea
          id={id}
          name="choices"
          rows={3}
          defaultValue={state.values?.choices ?? field.choices.join("\n")}
          aria-describedby={`${id}-hint${state.fieldErrors?.choices ? ` ${id}-error` : ""}`}
          aria-invalid={state.fieldErrors?.choices ? true : undefined}
        />
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          Taking a choice away clears it for everyone who had it. This
          can&apos;t be undone.
        </p>
        {state.fieldErrors?.choices ? (
          <p id={`${id}-error`} className="text-sm text-destructive">
            {state.fieldErrors.choices}
          </p>
        ) : null}
        <Button
          type="submit"
          variant="outline"
          size="sm"
          aria-disabled={pending || undefined}
          onClick={(e) => pending && e.preventDefault()}
        >
          {pending ? "Saving…" : `Save choices for ${field.name}`}
        </Button>
      </form>
      <p
        role="status"
        className={state.error ? "text-sm text-destructive" : "text-sm"}
        data-testid={`fairness-${field.id}-saved`}
      >
        {state.error ?? state.message ?? ""}
      </p>
    </div>
  );
}

function RemoveField({
  field,
  onRemoved,
}: {
  field: FairnessField;
  onRemoved: (m: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const keepRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const last = useRef(confirming);
  useEffect(() => {
    if (last.current === confirming) return;
    last.current = confirming;
    (confirming ? keepRef : removeRef).current?.focus();
  }, [confirming]);
  const questionId = `fairness-${field.id}-remove-question`;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirming ? (
        <>
          <p id={questionId} className="w-full text-sm font-medium">
            Remove {field.name}? Removing it deletes everyone&apos;s{" "}
            {field.name} values. This can&apos;t be undone.
          </p>
          <Button
            variant="destructive"
            size="sm"
            aria-describedby={questionId}
            aria-disabled={pending || undefined}
            onClick={() =>
              !pending &&
              start(async () => {
                const r = await removeFairnessFieldAction(field.id);
                if (r.error) setError(r.error);
                else onRemoved(r.message ?? "");
              })
            }
          >
            {pending ? "Removing…" : `Remove ${field.name} and its values`}
          </Button>
          <Button
            ref={keepRef}
            variant="outline"
            size="sm"
            onClick={() => setConfirming(false)}
          >
            Keep it
          </Button>
        </>
      ) : (
        <Button
          ref={removeRef}
          variant="outline"
          size="sm"
          onClick={() => setConfirming(true)}
        >
          Remove {field.name}
        </Button>
      )}
      {error ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
