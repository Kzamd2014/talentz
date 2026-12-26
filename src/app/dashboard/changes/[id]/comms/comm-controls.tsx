"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CHANNELS, COMM_KINDS, COMM_LIMITS, type CommField, EVERYONE, KIND_WORDS } from "@/lib/comms/validate";
import { OFFLINE, OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { addSuggestedAction, type CommFormState, type CommValues, deleteCommAction, setCommDoneAction } from "./actions";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";
const ORDER: CommField[] = ["kind", "audience", "title", "sender", "channel", "onDate", "body"];

export function CommForm({
  action,
  values,
  groups,
  submitLabel,
  idPrefix = "comm",
}: {
  action: (prev: CommFormState, form: FormData) => Promise<CommFormState>;
  values?: Partial<CommValues>;
  /** Groups to offer while typing who it's for. */
  groups: string[];
  submitLabel: string;
  idPrefix?: string;
}) {
  const [state, formAction, pending] = useActionState<CommFormState, FormData>(
    // A lost connection keeps what was typed.
    (prev, form) =>
      orOffline(action(prev, form), {
        errors: [OFFLINE_KEPT],
        values: Object.fromEntries(ORDER.map((f) => [f, String(form.get(f) ?? "")])) as CommValues,
        saved: prev.saved,
      }),
    {},
  );
  // After an add, the form starts empty rather than with the group it was opened for.
  const shown: Partial<CommValues> = state.values ?? (state.saved ? {} : (values ?? {}));
  const id = (f: CommField) => `${idPrefix}-${f}`;
  const describe = (f: CommField, hint = false) => ({
    "aria-invalid": state.fieldErrors?.[f] ? true : undefined,
    "aria-describedby": [state.fieldErrors?.[f] ? `${id(f)}-error` : "", hint ? `${id(f)}-hint` : ""].filter(Boolean).join(" ") || undefined,
  });
  const error = (f: CommField) =>
    state.fieldErrors?.[f] ? (
      <p id={`${id(f)}-error`} className="text-sm text-destructive">
        {state.fieldErrors[f]}
      </p>
    ) : null;

  // After a refused save, go to the first field to fix. After an add, start again at the top.
  useEffect(() => {
    const target = ORDER.find((f) => state.fieldErrors?.[f]) ?? (state.message || state.errors?.length ? "kind" : undefined);
    if (target) document.getElementById(id(target))?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <div className="space-y-3">
      <p role="status" className="text-sm" data-testid={`${idPrefix}-status`}>
        {state.errors?.length ? (
          <span className="text-destructive">
            {state.fieldErrors ? `Please fix ${state.errors.length === 1 ? "1 problem" : `${state.errors.length} problems`}: ` : ""}
            {state.errors.join(" ")}
          </span>
        ) : (
          (state.message ?? "")
        )}
      </p>
      <form action={formAction} className="space-y-5" noValidate key={`${state.saved ?? 0}-${JSON.stringify(state.values ?? null)}`}>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={id("kind")}>Message or training</Label>
            <select id={id("kind")} name="kind" className={selectClass} defaultValue={shown.kind || "message"} {...describe("kind")}>
              {COMM_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_WORDS[k]}
                </option>
              ))}
            </select>
            {error("kind")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={id("audience")}>Who it&apos;s for</Label>
            <Input
              id={id("audience")}
              name="audience"
              required
              maxLength={COMM_LIMITS.audience}
              list={`${idPrefix}-groups`}
              defaultValue={shown.audience}
              {...describe("audience")}
            />
            <datalist id={`${idPrefix}-groups`}>
              {[EVERYONE, ...groups].map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            {error("audience")}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={id("title")}>What it&apos;s about</Label>
          <Input id={id("title")} name="title" required maxLength={COMM_LIMITS.title} defaultValue={shown.title} {...describe("title")} />
          {error("title")}
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor={id("sender")}>Who gives it (optional)</Label>
            <Input id={id("sender")} name="sender" maxLength={COMM_LIMITS.sender} defaultValue={shown.sender} {...describe("sender")} />
            {error("sender")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={id("channel")}>How (optional)</Label>
            <Input id={id("channel")} name="channel" maxLength={COMM_LIMITS.channel} list={`${idPrefix}-channels`} defaultValue={shown.channel} {...describe("channel")} />
            <datalist id={`${idPrefix}-channels`}>
              {CHANNELS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            {error("channel")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={id("onDate")}>Date (optional)</Label>
            <Input id={id("onDate")} name="onDate" type="date" defaultValue={shown.onDate} {...describe("onDate")} />
            {error("onDate")}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={id("body")}>What it says (optional)</Label>
          <Textarea id={id("body")} name="body" rows={6} defaultValue={shown.body} {...describe("body", true)} />
          <p id={`${id("body")}-hint`} className="text-xs text-muted-foreground">
            Notes or the full text. Don&apos;t include survey comments.
          </p>
          {error("body")}
        </div>
        <Button type="submit" busy={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </form>
    </div>
  );
}

/** Adds the suggestions that aren't planned yet. The message stays after the button goes. */
export function SuggestButton({ changeId, count, first }: { changeId: string; count: number; first: boolean }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ message?: string; error?: string }>({});
  const status = useRef<HTMLParagraphElement>(null);
  // The button may be gone after this, so the keyboard goes to the message.
  useEffect(() => {
    if (result.message) status.current?.focus();
  }, [result]);
  return (
    <div className="space-y-2">
      {count ? (
        <Button
          type="button"
          variant={first ? "default" : "outline"}
          aria-disabled={pending || undefined}
          className="aria-disabled:opacity-60"
          onClick={() => !pending && start(async () => setResult(await orOffline(addSuggestedAction(changeId), { error: OFFLINE })))}
        >
          {pending ? "Adding…" : `Add ${count} ${count === 1 ? "suggestion" : "suggestions"}`}
        </Button>
      ) : null}
      <p ref={status} tabIndex={-1} role="status" className="text-sm outline-none" data-testid="suggest-status">
        {result.error ? <span className="text-destructive">{result.error}</span> : (result.message ?? "")}
      </p>
    </div>
  );
}

export function DoneButton({ changeId, commId, title, done }: { changeId: string; commId: string; title: string; done: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-disabled={pending || undefined}
        className="aria-disabled:opacity-60"
        onClick={() => {
          if (pending) return;
          start(async () => setError((await orOffline(setCommDoneAction(changeId, commId, !done), { error: OFFLINE })).error));
        }}
      >
        {done ? "Mark not done" : "Mark done"}
        <span className="sr-only">{title}</span>
      </Button>
      {error ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** Removing needs a second press, so it can't happen by accident. */
export function DeleteCommButton({ changeId, commId, title }: { changeId: string; commId: string; title: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const keepRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  // Keep the keyboard in place as the buttons swap.
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (asked.current) removeRef.current?.focus();
    asked.current = asked.current || confirming;
  }, [confirming]);
  return (
    <div className="flex flex-wrap items-center gap-3">
      {confirming ? (
        <>
          <p id="remove-comm-question" className="w-full text-sm font-medium">
            Remove &ldquo;{title}&rdquo; from the plan? Its text is deleted too.
          </p>
          <Button
            variant="destructive"
            aria-describedby="remove-comm-question"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:opacity-60"
            aria-disabled={pending || undefined}
            onClick={() =>
              !pending &&
              start(async () => {
                const result = await orOffline(deleteCommAction(changeId, commId), { error: OFFLINE });
                if (result?.error) setError(result.error);
              })
            }
          >
            Yes, remove it
          </Button>
          <Button ref={keepRef} variant="outline" aria-describedby="remove-comm-question" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </>
      ) : (
        <Button ref={removeRef} variant="outline" onClick={() => setConfirming(true)}>
          Remove from the plan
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
