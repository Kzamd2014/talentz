"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PEOPLE_LIMITS } from "@/lib/people/validate";
import { pastePeopleAction, type PasteState, type PersonFormState, type TeamFormState } from "./actions";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";

type Field = { id: string; error?: string; hint?: string };

/** aria props tying a field to its hint and error. */
function described({ id, error, hint }: Field) {
  const ids = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return { "aria-invalid": error ? true : undefined, "aria-describedby": ids || undefined };
}

function FieldHint({ id, hint }: Field) {
  return hint ? (
    <p id={`${id}-hint`} className="text-sm text-muted-foreground">
      {hint}
    </p>
  ) : null;
}

function FieldError({ id, error }: Field) {
  return error ? (
    <p id={`${id}-error`} className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

/** Status line under a form, and focus on the first field to fix (or the first field after an add). */
function useFormFocus(
  state: { fieldErrors?: Record<string, string | undefined>; message?: string; error?: string },
  order: string[],
  prefix: string,
) {
  // Effects run again when a cached page is shown again; only move focus once per result.
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    const first = order.find((f) => state.fieldErrors?.[f]);
    if (first) document.getElementById(`${prefix}-${first}`)?.focus();
    else if (state.error) document.getElementById(`${prefix}-status`)?.focus();
    // After a save, focus stays on the button and the status line is read out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}

function Status({ testId, error, message }: { testId: string; error?: string; message?: string }) {
  return (
    <p id={testId} role="status" tabIndex={-1} className="text-sm outline-none" data-testid={testId}>
      {error ? <span className="text-destructive">{error}</span> : (message ?? "")}
    </p>
  );
}

export function TeamForm({
  action,
  values,
  submitLabel,
  idPrefix,
}: {
  action: (prev: TeamFormState, form: FormData) => Promise<TeamFormState>;
  values?: { name: string; groupTags: string };
  submitLabel: string;
  idPrefix: string;
}) {
  const [state, formAction, pending] = useActionState<TeamFormState, FormData>(action, {});
  const shown = { name: "", groupTags: "", ...values, ...state.values };
  useFormFocus(state, ["name", "groupTags"], idPrefix);
  const name: Field = { id: `${idPrefix}-name`, error: state.fieldErrors?.name };
  const tags: Field = { id: `${idPrefix}-groupTags`, error: state.fieldErrors?.groupTags, hint: "yes" };
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={name.id}>Team name</Label>
            <Input id={name.id} name="name" required maxLength={PEOPLE_LIMITS.teamName} defaultValue={shown.name} {...described(name)} />
            <FieldError {...name} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={tags.id}>Survey groups in this team (optional)</Label>
            <Input id={tags.id} name="groupTags" defaultValue={shown.groupTags} placeholder="For example: Sales East, Sales West" {...described(tags)} />
            <p id={`${tags.id}-hint`} className="text-xs text-muted-foreground">
              The group names you use when adding people to a survey, separated by commas. Each group can be in one team.
            </p>
            <FieldError {...tags} />
          </div>
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </form>
      <Status testId={`${idPrefix}-status`} error={state.error ?? (state.fieldErrors ? "Please fix the fields marked below." : undefined)} message={state.message} />
    </div>
  );
}

export function PersonForm({
  action,
  teams,
  values,
  submitLabel,
  idPrefix,
  keepBlank = false,
  hideIdentity = false,
  fairness = [],
}: {
  action: (prev: PersonFormState, form: FormData) => Promise<PersonFormState>;
  teams: { id: string; name: string }[];
  values?: { name: string; email: string; team: string; jobTitle: string; level?: string; location?: string; fairness?: Record<string, string> };
  /** The organization's optional fairness fields, if an owner added any. */
  fairness?: { id: string; name: string; choices: string[] }[];
  submitLabel: string;
  idPrefix: string;
  /** Pseudonymous mode, editing: the name and email aren't shown, and blank keeps them. */
  keepBlank?: boolean;
  /** Pseudonymous mode, a non-owner editing: no name or email fields at all. */
  hideIdentity?: boolean;
}) {
  const [state, formAction, pending] = useActionState<PersonFormState, FormData>(action, {});
  const shown = { name: "", email: "", team: "", jobTitle: "", level: "", location: "", fairness: {} as Record<string, string>, ...values, ...state.values };
  useFormFocus(state, ["name", "email", "team", "jobTitle", "level", "location"], idPrefix);
  const keepHint = keepBlank ? "Hidden in pseudonymous mode. Leave blank to keep it, or type a new one to replace it." : undefined;
  const f = (key: "name" | "email" | "team" | "jobTitle" | "level" | "location"): Field => ({
    id: `${idPrefix}-${key}`,
    error: state.fieldErrors?.[key],
    hint: key === "name" || key === "email" ? keepHint : key === "level" ? "For example: Individual contributor, Manager, Director." : undefined,
  });
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="grid gap-4 sm:grid-cols-2">
          {hideIdentity ? null : (
            <>
          <div className="space-y-2">
            <Label htmlFor={f("name").id}>{keepBlank ? "New name (optional)" : "Name"}</Label>
            <Input id={f("name").id} name="name" required={!keepBlank} autoComplete="off" maxLength={PEOPLE_LIMITS.name} defaultValue={shown.name} {...described(f("name"))} />
            <FieldHint {...f("name")} />
            <FieldError {...f("name")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={f("email").id}>{keepBlank ? "New work email (optional)" : "Work email"}</Label>
            <Input
              id={f("email").id}
              name="email"
              type="email"
              required={!keepBlank}
              autoComplete="off"
              maxLength={PEOPLE_LIMITS.email}
              defaultValue={shown.email}
              {...described(f("email"))}
            />
            <FieldHint {...f("email")} />
            <FieldError {...f("email")} />
          </div>
            </>
          )}
          <div className="space-y-2">
            <Label htmlFor={f("team").id}>Team (optional)</Label>
            <select id={f("team").id} name="team" className={selectClass} defaultValue={shown.team} {...described(f("team"))}>
              <option value="">No team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <FieldError {...f("team")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={f("jobTitle").id}>Job title (optional)</Label>
            <Input id={f("jobTitle").id} name="jobTitle" maxLength={PEOPLE_LIMITS.jobTitle} defaultValue={shown.jobTitle} {...described(f("jobTitle"))} />
            <FieldError {...f("jobTitle")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={f("level").id}>Level (optional)</Label>
            <Input id={f("level").id} name="level" maxLength={PEOPLE_LIMITS.level} defaultValue={shown.level} {...described(f("level"))} />
            <FieldHint {...f("level")} />
            <FieldError {...f("level")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={f("location").id}>Location (optional)</Label>
            <Input id={f("location").id} name="location" maxLength={PEOPLE_LIMITS.location} defaultValue={shown.location} {...described(f("location"))} />
            <FieldError {...f("location")} />
          </div>
        </div>
        {fairness.length ? (
          <fieldset className="space-y-3 rounded-lg border p-4" aria-describedby={`${idPrefix}-fairness-hint`}>
            <legend className="px-1 text-sm font-medium">Fairness fields (optional)</legend>
            <p id={`${idPrefix}-fairness-hint`} className="text-xs text-muted-foreground">
              Used only to check fairness. Managers never see it, and it is never sent to an AI service. Only fill this in with what the
              person has told you; otherwise leave it as &quot;Not given&quot;.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {fairness.map((field) => (
                <div key={field.id} className="space-y-2">
                  <Label htmlFor={`${idPrefix}-fairness-${field.id}`}>{field.name}</Label>
                  <select
                    id={`${idPrefix}-fairness-${field.id}`}
                    name={`fairness:${field.id}`}
                    className={selectClass}
                    defaultValue={shown.fairness?.[field.id] ?? ""}
                  >
                    <option value="">Not given</option>
                    {field.choices.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </fieldset>
        ) : null}
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </form>
      <Status testId={`${idPrefix}-status`} error={state.error ?? (state.fieldErrors ? "Please fix the fields marked below." : undefined)} message={state.message} />
    </div>
  );
}

export function PastePeopleForm() {
  const [state, formAction, pending] = useActionState<PasteState, FormData>(pastePeopleAction, {});
  // The form is rebuilt after each try, so put the keyboard back: on the result.
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.error || state.message) document.getElementById("paste-status")?.focus();
  }, [state]);
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-3" noValidate key={state.saved ?? 0}>
        <div className="space-y-2">
          <Label htmlFor="paste-people">Paste from a spreadsheet</Label>
          <p id="paste-people-hint" className="text-sm text-muted-foreground">
            One person per line: name, work email, then team and job title if you have them. Someone already on the list
            is updated. Teams that don&apos;t exist yet are added.
          </p>
          <Textarea
            id="paste-people"
            name="people"
            rows={5}
            defaultValue={state.text ?? ""}
            placeholder={"Kim Lee, kim@example.com, Sales, Account lead\nPat Ng, pat@example.com"}
            aria-describedby="paste-people-hint"
          />
        </div>
        <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
          {pending ? "Adding…" : "Add these people"}
        </Button>
      </form>
      <Status testId="paste-status" error={state.error} message={state.message} />
      {state.problems?.length ? (
        <div className="space-y-1" data-testid="paste-problems">
          <h4 className="text-sm font-semibold">Lines not added</h4>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {state.problems.map((p) => (
              <li key={p.line}>
                Line {p.line}: {p.reason} <span className="break-all text-muted-foreground">({p.text})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ManagersForm({
  action,
  managers,
  chosen,
}: {
  action: (prev: { error?: string; message?: string }, form: FormData) => Promise<{ error?: string; message?: string }>;
  managers: { id: string; email: string }[];
  chosen: string[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Managers who see this team</legend>
        {managers.map((m) => (
          <label key={m.id} htmlFor={`manager-${m.id}`} className="flex cursor-pointer items-center gap-2 rounded-md p-1 text-sm">
            <input
              type="checkbox"
              id={`manager-${m.id}`}
              name="managerId"
              value={m.id}
              defaultChecked={chosen.includes(m.id)}
              className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            />
            <span className="break-all">{m.email}</span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : "Save managers"}
      </Button>
      <Status testId="managers-status" error={state.error} message={state.message} />
    </form>
  );
}

/** A remove button that needs a second press, so it can't happen by accident. */
export function ConfirmRemove({
  question,
  label,
  confirmLabel,
  run,
}: {
  question: string;
  label: string;
  confirmLabel: string;
  run: () => Promise<{ error?: string } | undefined>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const keepRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  // Effects run again when a cached page is shown again: move focus only when `confirming` changes.
  const last = useRef(confirming);
  useEffect(() => {
    if (last.current === confirming) return;
    last.current = confirming;
    (confirming ? keepRef : removeRef).current?.focus();
  }, [confirming]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirming ? (
        <>
          <p id="remove-question" className="w-full text-sm font-medium">
            {question}
          </p>
          <Button
            variant="destructive"
            aria-describedby="remove-question"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-disabled={pending || undefined}
            onClick={() =>
              !pending &&
              start(async () => {
                const result = await run();
                if (result?.error) setError(result.error);
              })
            }
          >
            {confirmLabel}
          </Button>
          <Button ref={keepRef} variant="outline" aria-describedby="remove-question" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button ref={removeRef} variant="outline" onClick={() => setConfirming(true)}>
          {label}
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
