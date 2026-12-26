"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { described, FieldError, type Field, selectClass, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { copyText } from "@/lib/copy-text";
import {
  ACTION_KIND_LABELS,
  ACTION_KINDS,
  ACTION_STATUS_LABELS,
  ACTION_STATUSES,
  LEVELS,
  PLAN_LIMITS,
} from "@/lib/dev-plans/validate";
import { RHYTHM_LABELS, RHYTHMS, type Rhythm } from "@/lib/dev-plans/check-ins";
import {
  type ActionFormState,
  type CheckInState,
  type GoalFormState,
  type LinkState,
  type NoteState,
  type PlanDetailsState,
  type RhythmState,
  type SuggestState,
  addSuggestedActionAction,
  sendPlanLinkAction,
  suggestActionsAction,
  setPlanStatusAction,
} from "./actions";

const generalError = (state: { error?: string; fieldErrors?: object }) =>
  state.error ?? (state.fieldErrors ? "Please fix the fields marked above." : undefined);

export function PlanDetailsForm({
  action,
  values,
  submitLabel,
  idPrefix,
}: {
  action: (prev: PlanDetailsState, form: FormData) => Promise<PlanDetailsState>;
  values?: { title: string; reviewOn: string };
  submitLabel: string;
  idPrefix: string;
}) {
  const [state, formAction, pending] = useActionState<PlanDetailsState, FormData>(action, {});
  const shown = { title: "", reviewOn: "", ...values, ...state.values };
  useFormFocus(state, ["title", "reviewOn"], idPrefix);
  const title: Field = { id: `${idPrefix}-title`, error: state.fieldErrors?.title };
  const review: Field = { id: `${idPrefix}-reviewOn`, error: state.fieldErrors?.reviewOn, hint: "yes" };
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={title.id}>Plan title</Label>
            <Input id={title.id} name="title" required maxLength={PLAN_LIMITS.title} defaultValue={shown.title} {...described(title)} />
            <FieldError {...title} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={review.id}>Review date (optional)</Label>
            <Input id={review.id} name="reviewOn" type="date" defaultValue={shown.reviewOn} {...described(review)} />
            <p id={`${review.id}-hint`} className="text-xs text-muted-foreground">
              When you and they will look at the plan together.
            </p>
            <FieldError {...review} />
          </div>
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </form>
      <Status id={`${idPrefix}-status`} error={generalError(state)} message={state.message} />
    </div>
  );
}

export type CompetencySet = { name: string; competencies: string[] };

export function GoalForm({
  action,
  sets,
  values,
  submitLabel,
  labelContext,
  idPrefix,
}: {
  action: (prev: GoalFormState, form: FormData) => Promise<GoalFormState>;
  sets: CompetencySet[];
  values?: { competency: string; currentLevel: string; targetLevel: string; why: string };
  submitLabel: string;
  /** Read by screen readers after the button label, so buttons on one page differ. */
  labelContext?: string;
  idPrefix: string;
}) {
  const [state, formAction, pending] = useActionState<GoalFormState, FormData>(action, {});
  const listed = new Set(sets.flatMap((s) => s.competencies));
  const start = values ?? { competency: "", currentLevel: "", targetLevel: "", why: "" };
  // A saved competency that isn't on any list shows as "your own".
  const initial =
    start.competency && !listed.has(start.competency)
      ? { ...start, competency: "own", customCompetency: start.competency }
      : { ...start, customCompetency: "" };
  const shown = { ...initial, ...state.values };
  const [choice, setChoice] = useState(shown.competency ?? "");
  // The form resets after a save (and keeps what was typed after a refusal): keep the "your own" box in step.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    setChoice(shown.competency ?? "");
  }
  useFormFocus(
    state,
    ["competency", "currentLevel", "targetLevel", "why"],
    idPrefix,
    choice === "own" ? { competency: `${idPrefix}-customCompetency` } : {},
  );
  const comp: Field = { id: `${idPrefix}-competency`, error: state.fieldErrors?.competency };
  const custom: Field = { id: `${idPrefix}-customCompetency`, error: state.fieldErrors?.competency };
  const current: Field = { id: `${idPrefix}-currentLevel`, error: state.fieldErrors?.currentLevel };
  const target: Field = { id: `${idPrefix}-targetLevel`, error: state.fieldErrors?.targetLevel };
  const why: Field = { id: `${idPrefix}-why`, error: state.fieldErrors?.why, hint: "yes" };
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={comp.id}>Competency</Label>
            <select
              id={comp.id}
              name="competency"
              className={selectClass}
              defaultValue={shown.competency}
              onChange={(e) => setChoice(e.target.value)}
              {...described(choice === "own" ? { id: comp.id } : comp)}
            >
              <option value="">Choose a competency</option>
              {sets.map((s) => (
                <optgroup key={s.name} label={s.name}>
                  {s.competencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </optgroup>
              ))}
              <option value="own">Type your own</option>
            </select>
            {choice === "own" ? null : <FieldError {...comp} />}
          </div>
          {choice === "own" ? (
            <div className="space-y-2">
              <Label htmlFor={custom.id}>Your own competency</Label>
              <Input
                id={custom.id}
                name="customCompetency"
                maxLength={PLAN_LIMITS.competency}
                defaultValue={shown.customCompetency}
                {...described(custom)}
              />
              <FieldError {...custom} />
            </div>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <LevelSelect field={current} name="currentLevel" label="Where they are now" value={shown.currentLevel ?? ""} />
          <LevelSelect field={target} name="targetLevel" label="Level to aim for" value={shown.targetLevel ?? ""} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={why.id}>Why this matters (optional)</Label>
          <Textarea id={why.id} name="why" rows={2} maxLength={PLAN_LIMITS.why} defaultValue={shown.why} {...described(why)} />
          <p id={`${why.id}-hint`} className="text-xs text-muted-foreground">
            The person will read this on their plan.
          </p>
          <FieldError {...why} />
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : submitLabel}
          {labelContext ? <span className="sr-only"> {labelContext}</span> : null}
        </Button>
      </form>
      <Status id={`${idPrefix}-status`} error={generalError(state)} message={state.message} />
    </div>
  );
}

function LevelSelect({ field, name, label, value }: { field: Field; name: string; label: string; value: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={field.id}>{label}</Label>
      <select id={field.id} name={name} className={selectClass} defaultValue={value} {...described(field)}>
        <option value="">Choose 1 to 5</option>
        {LEVELS.map((l) => (
          <option key={l} value={l}>
            {l}
          </option>
        ))}
      </select>
      <FieldError {...field} />
    </div>
  );
}

export function ActionForm({
  action,
  values,
  submitLabel,
  labelContext,
  idPrefix,
}: {
  action: (prev: ActionFormState, form: FormData) => Promise<ActionFormState>;
  values?: { text: string; kind: string; dueOn: string; status: string };
  submitLabel: string;
  labelContext?: string;
  idPrefix: string;
}) {
  const [state, formAction, pending] = useActionState<ActionFormState, FormData>(action, {});
  const shown = { text: "", kind: "", dueOn: "", status: "not_started", ...values, ...state.values };
  useFormFocus(state, ["text", "kind", "dueOn", "status"], idPrefix);
  const f = (key: "text" | "kind" | "dueOn" | "status"): Field => ({ id: `${idPrefix}-${key}`, error: state.fieldErrors?.[key] });
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="space-y-2">
          <Label htmlFor={f("text").id}>Action</Label>
          <Input id={f("text").id} name="text" maxLength={PLAN_LIMITS.action} defaultValue={shown.text} {...described(f("text"))} />
          <FieldError {...f("text")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor={f("kind").id}>Type of action</Label>
            <select id={f("kind").id} name="kind" className={selectClass} defaultValue={shown.kind} {...described(f("kind"))}>
              <option value="">Choose a type</option>
              {ACTION_KINDS.map((k) => (
                <option key={k} value={k}>
                  {ACTION_KIND_LABELS[k]}
                </option>
              ))}
            </select>
            <FieldError {...f("kind")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={f("dueOn").id}>Due date (optional)</Label>
            <Input id={f("dueOn").id} name="dueOn" type="date" defaultValue={shown.dueOn} {...described(f("dueOn"))} />
            <FieldError {...f("dueOn")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={f("status").id}>Status</Label>
            <select id={f("status").id} name="status" className={selectClass} defaultValue={shown.status} {...described(f("status"))}>
              {ACTION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ACTION_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
            <FieldError {...f("status")} />
          </div>
        </div>
        <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : submitLabel}
          {labelContext ? <span className="sr-only"> {labelContext}</span> : null}
        </Button>
      </form>
      <Status id={`${idPrefix}-status`} error={generalError(state)} message={state.message} />
    </div>
  );
}

/** Close or reopen a plan, saying what happened next to the button. */
export function PlanStatusButton({ planId, status }: { planId: string; status: "open" | "closed" }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState("");
  const change = status === "open" ? "close" : "reopen";
  return (
    <div className="space-y-2">
      <Button
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          start(async () => {
            const result = await setPlanStatusAction(planId, change);
            setError(result.error);
            setMessage(result.error ? "" : change === "close" ? "Plan closed. Reopen it to make changes." : "Plan reopened.");
          });
        }}
      >
        {pending ? (change === "close" ? "Closing…" : "Reopening…") : status === "open" ? "Close this plan" : "Reopen this plan"}
      </Button>
      <p role="status" className="text-sm" data-testid="plan-status-message">
        {error ? <span className="text-destructive">{error}</span> : message}
      </p>
    </div>
  );
}

/** Say something in the page's status line (see PlanLive), e.g. after the part of the page that did it is gone. */
function announce(text: string) {
  const live = document.getElementById("plan-live");
  if (!live) return;
  // Clear first, so the same message said twice is read twice.
  live.textContent = "";
  setTimeout(() => {
    live.textContent = text;
  }, 50);
}

/** A status line for the whole plan page, for messages from parts that disappear. */
export function PlanLive() {
  return <p id="plan-live" role="status" className="sr-only" data-testid="plan-live" />;
}

/**
 * A remove button that needs a second press. `id` keeps several on one page apart.
 * After a remove that takes this button away, focus moves to `doneFocusId` and `doneMessage` is read out.
 */
export function ConfirmButton({
  id,
  question,
  label,
  labelContext,
  confirmLabel,
  run,
  doneFocusId,
  doneMessage,
  pendingLabel = "Removing…",
}: {
  id: string;
  question: string;
  label: string;
  labelContext?: string;
  confirmLabel: string;
  run: () => Promise<{ error?: string } | undefined>;
  doneFocusId?: string;
  doneMessage?: string;
  /** Shown while it runs, such as "Closing…". */
  pendingLabel?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const keepRef = useRef<HTMLButtonElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  // Effects run again when a cached page is shown again: move focus only when `confirming` changes.
  const last = useRef(confirming);
  useEffect(() => {
    if (last.current === confirming) return;
    last.current = confirming;
    (confirming ? keepRef : askRef).current?.focus();
  }, [confirming]);
  const questionId = `${id}-question`;
  const context = labelContext ? <span className="sr-only"> {labelContext}</span> : null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirming ? (
        <>
          <p id={questionId} className="w-full text-sm font-medium">
            {question}
          </p>
          <Button
            variant="destructive"
            size="sm"
            aria-describedby={questionId}
            aria-disabled={pending || undefined}
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            onClick={() => {
              if (pending) return;
              start(async () => {
                const result = await run();
                if (result?.error) {
                  setError(result.error);
                  return;
                }
                if (doneMessage) announce(doneMessage);
                // Wait for the page to show the change before moving focus.
                if (doneFocusId) setTimeout(() => document.getElementById(doneFocusId)?.focus(), 100);
              });
            }}
          >
            {pending ? pendingLabel : confirmLabel}
          </Button>
          <Button ref={keepRef} size="sm" variant="outline" aria-describedby={questionId} onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button ref={askRef} size="sm" variant="outline" onClick={() => setConfirming(true)}>
          {label}
          {context}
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

/** Email the person a new private link, or make one to copy. */
export function PlanLinkPanel({ planId, sent }: { planId: string; sent: boolean }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"email" | "copy" | null>(null);
  const [state, setState] = useState<LinkState>({});
  const urlRef = useRef<HTMLInputElement>(null);
  const run = (how: "email" | "copy") => {
    if (pending) return;
    setBusy(how);
    start(async () => {
      const sending = sendPlanLinkAction(planId, how);
      // If copying isn't allowed here, the link is shown to copy by hand.
      const copying =
        how === "copy" &&
        copyText(
          sending.then(({ url }) => {
            if (!url) throw new Error("No link to copy");
            return url;
          }),
        );
      const result = await sending;
      const copied = await copying;
      setState(copied ? { ...result, message: `Link copied. ${result.message ?? ""}`.trim() } : result);
      setBusy(null);
      if (result.url) setTimeout(() => urlRef.current?.select(), 50);
    });
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <Button aria-disabled={pending || undefined} onClick={() => run("email")}>
          {busy === "email" ? "Sending…" : sent ? "Email a new link" : "Email the link"}
        </Button>
        <Button variant="outline" aria-disabled={pending || undefined} onClick={() => run("copy")}>
          {busy === "copy" ? "Making a link…" : "Make a link to copy"}
        </Button>
      </div>
      <p className="max-w-2xl text-xs text-muted-foreground">
        A copied link is for you to send them, privately. Whoever opens it can read the plan and choose whether
        their manager sees it, so don&apos;t open it yourself or post it anywhere others can see it.
      </p>
      {state.url ? (
        <div className="space-y-2">
          <Label htmlFor="plan-link-url">Link to send them yourself</Label>
          <Input id="plan-link-url" ref={urlRef} readOnly value={state.url} className="font-mono md:text-xs" data-testid="plan-link-url" />
        </div>
      ) : null}
      <p role="status" className="text-sm" data-testid="plan-link-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}

export function NoteForm({ action, idPrefix }: { action: (prev: NoteState, form: FormData) => Promise<NoteState>; idPrefix: string }) {
  const [state, formAction, pending] = useActionState<NoteState, FormData>(action, {});
  useFormFocus(state, ["text"], idPrefix);
  const field: Field = { id: `${idPrefix}-text`, error: state.fieldErrors?.text };
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-3" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="space-y-2">
          <Label htmlFor={field.id}>Note</Label>
          <Textarea id={field.id} name="text" rows={3} maxLength={2000} defaultValue={state.values?.text ?? ""} {...described(field)} />
          <FieldError {...field} />
        </div>
        <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
          {pending ? "Adding…" : "Add note"}
        </Button>
      </form>
      <Status id={`${idPrefix}-status`} error={state.error} message={state.message} />
    </div>
  );
}

export function RhythmForm({ action, value, idPrefix }: { action: (prev: RhythmState, form: FormData) => Promise<RhythmState>; value: Rhythm; idPrefix: string }) {
  const [state, formAction, pending] = useActionState<RhythmState, FormData>(action, {});
  useFormFocus(state, [], idPrefix);
  const field: Field = { id: `${idPrefix}-rhythm`, hint: "yes" };
  return (
    <div className="space-y-3">
      <form action={formAction} className="flex flex-wrap items-end gap-3" noValidate>
        <div className="space-y-2">
          <Label htmlFor={field.id}>How often to check in</Label>
          <select id={field.id} name="rhythm" className={`${selectClass} w-auto min-w-56`} defaultValue={value} {...described(field)}>
            {RHYTHMS.map((r) => (
              <option key={r} value={r}>
                {RHYTHM_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : "Save rhythm"}
        </Button>
      </form>
      <p id={`${field.id}-hint`} className="max-w-2xl text-xs text-muted-foreground">
        A week before each check-in, Talentz emails you and your colleagues a reminder. The person gets one too once
        they have a link to their plan.
      </p>
      <Status id={`${idPrefix}-status`} error={state.error} message={state.message} />
    </div>
  );
}

export function CheckInForm({
  action,
  goals,
  today,
  idPrefix,
}: {
  action: (prev: CheckInState, form: FormData) => Promise<CheckInState>;
  /** Each goal with the level to start the select at (its latest). */
  goals: { id: string; competency: string; latest: number }[];
  today: string;
  idPrefix: string;
}) {
  const [state, formAction, pending] = useActionState<CheckInState, FormData>(action, {});
  // On a levels error, focus the first goal left without a level.
  const firstEmpty = goals.find((g) => !state.values?.levels[g.id]) ?? goals[0];
  useFormFocus(state, ["heldOn", "levels", "note"], idPrefix, firstEmpty ? { levels: `${idPrefix}-level-${firstEmpty.id}` } : {});
  const held: Field = { id: `${idPrefix}-heldOn`, error: state.fieldErrors?.heldOn };
  const note: Field = { id: `${idPrefix}-note`, error: state.fieldErrors?.note, hint: "yes" };
  const levelsError = state.fieldErrors?.levels;
  const shown = { heldOn: today, note: "", ...state.values };
  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-4" noValidate key={JSON.stringify(state.values ?? null)}>
        <div className="max-w-xs space-y-2">
          <Label htmlFor={held.id}>Date of the check-in</Label>
          <Input id={held.id} name="heldOn" type="date" max={today} defaultValue={shown.heldOn} {...described(held)} />
          <FieldError {...held} />
        </div>
        {goals.length ? (
          <fieldset className="space-y-3" aria-describedby={levelsError ? `${idPrefix}-levels-error` : undefined}>
            <legend className="text-sm font-medium">Level you agreed for each goal, from 1 to 5</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {goals.map((g) => {
                const id = `${idPrefix}-level-${g.id}`;
                const value = state.values?.levels[g.id] ?? String(g.latest);
                return (
                  <div key={g.id} className="space-y-2">
                    <Label htmlFor={id}>{g.competency}</Label>
                    <select id={id} name={`level-${g.id}`} className={selectClass} defaultValue={value} aria-invalid={levelsError && !value ? true : undefined}
                      aria-describedby={levelsError ? `${idPrefix}-levels-error` : undefined}
                    >
                      <option value="">Choose 1 to 5</option>
                      {LEVELS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
            <FieldError id={`${idPrefix}-levels`} error={levelsError} />
          </fieldset>
        ) : null}
        <div className="space-y-2">
          <Label htmlFor={note.id}>Check-in note{goals.length ? " (optional)" : " (required)"}</Label>
          <Textarea id={note.id} name="note" rows={3} maxLength={2000} defaultValue={shown.note} {...described(note)} />
          <p id={`${note.id}-hint`} className="text-xs text-muted-foreground">
            What you talked about and what happens next. They see this on their plan page.
          </p>
          <FieldError {...note} />
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : "Record check-in"}
        </Button>
      </form>
      <Status id={`${idPrefix}-status`} error={generalError(state)} message={state.message} />
    </div>
  );
}

/** "Suggest actions" for one goal: shows suggestions to add one by one. */
export function SuggestActions({ planId, goalId, competency }: { planId: string; goalId: string; competency: string }) {
  const [state, setState] = useState<SuggestState | null>(null);
  const [added, setAdded] = useState<number[]>([]);
  const [addingIndex, setAddingIndex] = useState<number | null>(null);
  const [focusAdded, setFocusAdded] = useState<number | null>(null);
  const [status, setStatus] = useState<{ error?: string; message?: string }>({});
  const [pending, start] = useTransition();
  const [adding, startAdding] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const shown = useRef<SuggestState | null>(null);
  useEffect(() => {
    if (state && shown.current !== state) {
      shown.current = state;
      listRef.current?.focus();
    }
  }, [state]);
  const id = `suggest-${goalId}`;
  // The Add button turns into "Added": keep focus there rather than losing it.
  useEffect(() => {
    if (focusAdded !== null) document.getElementById(`${id}-added-${focusAdded}`)?.focus();
  }, [focusAdded, id]);
  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          start(async () => {
            setAdded([]);
            setStatus({});
            setState(await suggestActionsAction(planId, goalId));
          });
        }}
      >
        {pending ? "Finding suggestions…" : state ? "Suggest again" : "Suggest actions"}
        <span className="sr-only"> for {competency}</span>
      </Button>
      {state?.error ? (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      ) : null}
      {state?.actions ? (
        <div ref={listRef} tabIndex={-1} aria-labelledby={`${id}-heading`} aria-describedby={`${id}-source`} role="group" className="space-y-2 rounded-lg border bg-muted/30 p-3 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring" data-testid="suggestions">
          <p id={`${id}-heading`} className="text-sm font-medium">
            Suggested actions for {competency}
          </p>
          <p id={`${id}-source`} className="text-xs text-muted-foreground" data-testid="suggestions-source">
            {state.notice ??
              (state.source === "ai"
                ? "Suggested by your organization's AI provider from the competency, levels and job title only. Check them before adding."
                : "From Talentz's own list of suggested actions.")}
          </p>
          <ul className="space-y-2">
            {state.actions.map((a, n) => (
              <li key={`${n}-${a.text}`} className="flex flex-wrap items-start justify-between gap-2 rounded-md border bg-card p-2" data-testid="suggestion">
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{a.text}</p>
                  <p className="text-xs text-muted-foreground">{ACTION_KIND_LABELS[a.kind]}</p>
                </div>
                {added.includes(n) ? (
                  <span id={`${id}-added-${n}`} tabIndex={-1} className="rounded-sm text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring">
                    Added<span className="sr-only">: {a.text}</span>
                  </span>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-disabled={adding || undefined}
                    onClick={() => {
                      if (adding) return;
                      setAddingIndex(n);
                      startAdding(async () => {
                        const result = await addSuggestedActionAction(planId, goalId, a);
                        setStatus(result);
                        setAddingIndex(null);
                        if (!result.error) {
                          setAdded((x) => [...x, n]);
                          setFocusAdded(n);
                        }
                      });
                    }}
                  >
                    {addingIndex === n ? "Adding…" : "Add"}
                    <span className="sr-only"> suggested action {n + 1}: {a.text}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Status id={`${id}-status`} error={status.error} message={status.message} />
    </div>
  );
}
