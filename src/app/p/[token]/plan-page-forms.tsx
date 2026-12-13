"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { described, FieldError, type Field, selectClass, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LEVELS } from "@/lib/dev-plans/validate";
import {
  acceptNoticeAction,
  addNoteAction,
  type NoteFormState,
  type PageState,
  setActionDoneAction,
  setSelfLevelAction,
  setSharingAction,
} from "./actions";

/** "I've read this": records the date and opens the plan. */
export function AcceptNotice({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="space-y-2">
      <Button
        size="lg"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          start(async () => {
            const result = await acceptNoticeAction(token);
            setError(result.error);
            // The plan replaces the notice: move focus to its title once it shows (see FocusPlanTitle).
            if (!result.error) sessionStorage.setItem(`plan-opened:${token}`, "1");
          });
        }}
      >
        {pending ? "Opening…" : "I've read this. Open my plan"}
      </Button>
      <p className="text-sm text-muted-foreground">The date you open it is recorded. Nothing else about your visit is.</p>
      <p role="status" className="text-sm text-destructive" data-testid="accept-status">
        {error ?? ""}
      </p>
    </div>
  );
}

/** Right after the notice is read, focus the plan's title once, so screen readers land on the plan. */
export function FocusPlanTitle({ token }: { token: string }) {
  useEffect(() => {
    const key = `plan-opened:${token}`;
    if (!sessionStorage.getItem(key)) return;
    sessionStorage.removeItem(key);
    const timer = setTimeout(() => document.getElementById("plan-title")?.focus(), 100);
    return () => clearTimeout(timer);
  }, [token]);
  return null;
}

/** The person's own view of where they are on a goal. */
export function SelfLevelForm({ token, goalId, competency, value }: { token: string; goalId: string; competency: string; value: number | null }) {
  const [state, formAction, pending] = useActionState<PageState, FormData>(setSelfLevelAction.bind(null, token, goalId), {});
  const id = `self-${goalId}`;
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <div className="space-y-2">
        <Label htmlFor={id}>
          Your own view of where you are now<span className="sr-only"> on {competency}</span>
        </Label>
        <select id={id} name="selfLevel" defaultValue={value ? String(value) : ""} aria-describedby="scale-hint" className={`${selectClass} w-48`}>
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

/** A checkbox that marks an action done or not done straight away. */
export function ActionDone({ token, actionId, text, done }: { token: string; actionId: string; text: string; done: boolean }) {
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(done);
  const [state, setState] = useState<PageState>({});
  const id = `done-${actionId}`;
  return (
    <div>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-md p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
        <input
          type="checkbox"
          id={id}
          checked={checked}
          aria-disabled={pending || undefined}
          onChange={(e) => {
            if (pending) return;
            const next = e.target.checked;
            setChecked(next);
            start(async () => {
              const result = await setActionDoneAction(token, actionId, next);
              if (result.error) setChecked(!next);
              setState(result);
            });
          }}
          className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-none"
        />
        <span className="text-sm font-medium">{text}</span>
      </label>
      <p role="status" className="pl-7 text-xs" data-testid={`${id}-status`}>
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}

export function PersonNoteForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState<NoteFormState, FormData>(addNoteAction.bind(null, token), {});
  useFormFocus(state, ["text"], "person-note");
  const field: Field = { id: "person-note-text", error: state.fieldErrors?.text, hint: "yes" };
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-3" noValidate key={state.text ?? "note"}>
        <div className="space-y-2">
          <Label htmlFor={field.id}>Add a note</Label>
          <Textarea id={field.id} name="text" rows={3} maxLength={2000} defaultValue={state.text ?? ""} {...described(field)} />
          <p id={`${field.id}-hint`} className="text-xs text-muted-foreground">
            For example, what went well since your last check-in, or where you&apos;d like help. Everyone who can see your plan can read it.
          </p>
          <FieldError {...field} />
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Adding…" : "Add note"}
        </Button>
      </form>
      <Status id="person-note-status" error={state.error} message={state.message} />
    </div>
  );
}

export function SharingToggle({ token, on }: { token: string; on: boolean }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<PageState>({});
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium" data-testid="sharing-state">
        {on ? "Shared with your manager." : "Not shared with your manager."}
      </p>
      <Button
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          start(async () => setState(await setSharingAction(token, !on)));
        }}
      >
        {pending ? "Saving…" : on ? "Stop sharing with my manager" : "Share with my manager"}
      </Button>
      <p role="status" className="text-sm" data-testid="sharing-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}
