"use client";

import Link from "next/link";
import { createContext, type ReactNode, useActionState, useContext, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROUND_LABELS } from "@/lib/changes/validate";
import {
  type AttachState,
  attachAssessmentAction,
  deleteChangeAction,
  detachAssessmentAction,
  setRoundLabelAction,
} from "../actions";

export const TIMELINE_HEADING_ID = "timeline-heading";

const Announce = createContext<(message: string) => void>(() => {});

/**
 * One status line for the timeline. When an assessment is taken out, its
 * item disappears, so the outcome is announced here and focus moves to the
 * Timeline heading instead of being lost.
 */
export function TimelineChanges({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const announce = (text: string) => {
    setMessage(text);
    document.getElementById(TIMELINE_HEADING_ID)?.focus();
  };
  return (
    <Announce.Provider value={announce}>
      {children}
      <p role="status" className="text-sm" data-testid="timeline-status">
        {message}
      </p>
    </Announce.Provider>
  );
}

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";

/** Suggestions for the label field; any text is fine. */
export function RoundLabelOptions() {
  return (
    <datalist id="round-labels">
      {ROUND_LABELS.map((l) => (
        <option key={l} value={l} />
      ))}
    </datalist>
  );
}

export function AttachForm({ changeId, options }: { changeId: string; options: { id: string; name: string; round: number }[] }) {
  const [state, formAction, pending] = useActionState<AttachState, FormData>(attachAssessmentAction.bind(null, changeId), {});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);
  const status = (
    <p id="attach-status" role="status" className="text-sm" data-testid="attach-status">
      {state.error ? <span className="text-destructive">{state.error}</span> : state.ok ? "Added to the timeline." : ""}
    </p>
  );
  const fieldError = (field: "assessment" | "label") =>
    state.error && state.field === field ? { "aria-invalid": true, "aria-describedby": "attach-status" } : {};
  return (
    <div className="space-y-2">
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">Every assessment already belongs to a change.</p>
      ) : (
    <form ref={formRef} action={formAction} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div className="space-y-2">
          <Label htmlFor="attach-assessment">Assessment</Label>
          <select id="attach-assessment" name="assessment" className={selectClass} defaultValue="" {...fieldError("assessment")}>
            <option value="" disabled>
              Choose an assessment
            </option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.round > 1 ? ` (round ${o.round})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="attach-label">Label (optional)</Label>
          <Input id="attach-label" name="roundLabel" list="round-labels" placeholder="Baseline" maxLength={60} {...fieldError("label")} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Adding…" : "Add to this change"}
        </Button>
      </div>
    </form>
      )}
      {status}
    </div>
  );
}

/** Edit an assessment's label in the change, or take it out of the change. */
export function AssessmentControls({ changeId, assessmentId, name, label }: { changeId: string; assessmentId: string; name: string; label: string | null }) {
  const announce = useContext(Announce);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const inputId = `label-${assessmentId}`;
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // Keep keyboard focus in place as the controls swap: back to "Edit label" after editing.
  useEffect(() => {
    if (!editing && wasEditing.current) editRef.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link
          href={`/dashboard/assessments/${assessmentId}/readiness`}
          className="text-sm font-medium underline underline-offset-4"
        >
          See readiness<span className="sr-only"> for {name}</span>
        </Link>
        <Button ref={editRef} size="sm" variant="ghost" onClick={() => setEditing(true)}>
          Edit label<span className="sr-only"> for {name}</span>
        </Button>
        {message ? (
          <p role="status" className={message.error ? "w-full text-xs text-destructive" : "w-full text-xs text-muted-foreground"}>
            {message.text}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get("roundLabel") ?? "");
          setMessage(undefined);
          start(async () => {
            const result = await setRoundLabelAction(changeId, assessmentId, value);
            setMessage(result.error ? { text: result.error, error: true } : { text: value.trim() ? `Label saved: ${value.trim()}.` : "Label cleared." });
            if (!result.error) setEditing(false);
          });
        }}
      >
        <div className="space-y-1">
          <Label htmlFor={inputId} className="text-xs">
            Label<span className="sr-only"> for {name}</span>
          </Label>
          <Input id={inputId} name="roundLabel" list="round-labels" defaultValue={label ?? ""} maxLength={60} className="h-8 w-40" autoFocus />
        </div>
        <Button type="submit" size="sm" variant="outline" disabled={pending}>
          Save<span className="sr-only"> label for {name}</span>
        </Button>
      </form>
      <Button
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await detachAssessmentAction(changeId, assessmentId);
            if (result.error) setMessage({ text: result.error, error: true });
            else announce(`${name} was taken out of this change. It is still on your dashboard.`);
          })
        }
      >
        Remove from change<span className="sr-only">: {name}</span>
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(false)}>
        Done<span className="sr-only"> editing {name}</span>
      </Button>
      <p role="status" className={message?.error ? "w-full text-xs text-destructive" : "w-full text-xs text-muted-foreground"}>
        {message?.text}
      </p>
    </div>
  );
}

/** Delete needs a second press, so it can't happen by accident. */
export function DeleteChangeButton({ changeId }: { changeId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const keepRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  // Keep the keyboard in place as the buttons swap.
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (asked.current) deleteRef.current?.focus();
    asked.current = asked.current || confirming;
  }, [confirming]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirming ? (
        <>
          <p role="status" className="w-full text-sm font-medium">
            Delete this change? Its assessments and results stay.
          </p>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await deleteChangeAction(changeId);
                if (result?.error) setError(result.error);
              })
            }
          >
            Yes, delete the change
          </Button>
          <Button ref={keepRef} variant="outline" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </>
      ) : (
        <Button ref={deleteRef} variant="outline" onClick={() => setConfirming(true)}>
          Delete change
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
