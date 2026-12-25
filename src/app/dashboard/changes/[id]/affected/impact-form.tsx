"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ASPECTS, IMPACT_LIMITS, type ImpactField, SIZE_HINTS, SIZE_WORDS } from "@/lib/affected/validate";
import { deleteImpactAction, type ImpactFormState, type ImpactValues } from "./actions";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";

const ORDER: ImpactField[] = ["group", "people", ...ASPECTS.map((a) => a.key), "sizes", "before", "after"];

export function ImpactForm({
  action,
  values,
  submitLabel,
  idPrefix = "affected",
}: {
  action: (prev: ImpactFormState, form: FormData) => Promise<ImpactFormState>;
  values?: Partial<ImpactValues>;
  submitLabel: string;
  idPrefix?: string;
}) {
  const [state, formAction, pending] = useActionState<ImpactFormState, FormData>(action, {});
  // After an add, the form starts empty rather than with the group it was opened for.
  const shown: Partial<ImpactValues> = state.values ?? (state.saved ? {} : (values ?? {}));
  const id = (f: ImpactField) => `${idPrefix}-${f}`;
  const describe = (f: ImpactField, hint = false) => {
    // The first size is where the keyboard goes when no size was chosen, so it reads that message too.
    const none = f === ASPECTS[0].key && state.fieldErrors?.sizes;
    const ids = [none ? `${id("sizes")}-error` : "", state.fieldErrors?.[f] ? `${id(f)}-error` : "", hint ? `${id(f)}-hint` : ""].filter(Boolean).join(" ");
    return { "aria-invalid": state.fieldErrors?.[f] ? true : undefined, "aria-describedby": ids || undefined };
  };
  const error = (f: ImpactField) =>
    state.fieldErrors?.[f] ? (
      <p id={`${id(f)}-error`} className="text-sm text-destructive">
        {state.fieldErrors[f]}
      </p>
    ) : null;

  // After a refused save, go to the first field to fix. After an add, start again at the group.
  useEffect(() => {
    const first = ORDER.find((f) => state.fieldErrors?.[f]);
    const target = first === "sizes" ? ASPECTS[0].key : (first ?? (state.message || state.errors?.length ? "group" : undefined));
    if (target) document.getElementById(id(target))?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <div className="space-y-3">
      <form action={formAction} className="space-y-6" noValidate key={`${state.saved ?? 0}-${JSON.stringify(state.values ?? null)}`}>
        <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
          <div className="space-y-2">
            <Label htmlFor={id("group")}>Group</Label>
            <Input
              id={id("group")}
              name="group"
              required
              maxLength={IMPACT_LIMITS.group}
              defaultValue={shown.group}
              placeholder="For example: Warehouse team"
              {...describe("group")}
            />
            {error("group")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={id("people")}>About how many people (optional)</Label>
            <Input id={id("people")} name="people" inputMode="numeric" maxLength={9} defaultValue={shown.people} {...describe("people")} />
            {error("people")}
          </div>
        </div>
        <fieldset className="space-y-3" aria-describedby={`${id("sizes")}-hint${state.fieldErrors?.sizes ? ` ${id("sizes")}-error` : ""}`}>
          <legend className="text-sm font-medium">What changes for them, and how much</legend>
          <p id={`${id("sizes")}-hint`} className="text-sm text-muted-foreground">
            {SIZE_WORDS.slice(1)
              .map((w, n) => `${w}: ${SIZE_HINTS[n + 1]}`)
              .join(". ")}
            .
          </p>
          {error("sizes")}
          <div className="grid gap-4 sm:grid-cols-2">
            {ASPECTS.map((a) => (
              <div key={a.key} className="space-y-2">
                <Label htmlFor={id(a.key)}>{a.label}</Label>
                <select id={id(a.key)} name={a.key} className={selectClass} defaultValue={shown[a.key] || "0"} {...describe(a.key, true)}>
                  {SIZE_WORDS.map((w, n) => (
                    <option key={w} value={n}>
                      {w}
                    </option>
                  ))}
                </select>
                <p id={`${id(a.key)}-hint`} className="text-xs text-muted-foreground">
                  {a.hint}
                </p>
                {error(a.key)}
              </div>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-5 sm:grid-cols-2">
          {(["before", "after"] as const).map((f) => (
            <div key={f} className="space-y-2">
              <Label htmlFor={id(f)}>{f === "before" ? "Today (optional)" : "After the change (optional)"}</Label>
              <Textarea id={id(f)} name={f} rows={3} maxLength={IMPACT_LIMITS[f]} defaultValue={shown[f]} {...describe(f)} />
              {error(f)}
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Describe the group, not one person, and don&apos;t record what anyone said in a survey.</p>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </form>
      <p role="status" className="text-sm" data-testid={`${idPrefix}-status`}>
        {state.errors?.length ? (
          <span className="text-destructive">
            Please fix {state.errors.length === 1 ? "1 problem" : `${state.errors.length} problems`}: {state.errors.join(" ")}
          </span>
        ) : (
          (state.message ?? "")
        )}
      </p>
    </div>
  );
}

/** Removing needs a second press, so it can't happen by accident. */
export function DeleteImpactButton({ changeId, impactId, group }: { changeId: string; impactId: string; group: string }) {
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
          <p id="remove-impact-question" className="w-full text-sm font-medium">
            Remove {group}? What you recorded about how this change affects them is deleted.
          </p>
          <Button
            variant="destructive"
            aria-describedby="remove-impact-question"
            className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await deleteImpactAction(changeId, impactId);
                if (result?.error) setError(result.error);
              })
            }
          >
            Yes, remove it
          </Button>
          <Button ref={keepRef} variant="outline" aria-describedby="remove-impact-question" onClick={() => setConfirming(false)}>
            Keep it
          </Button>
        </>
      ) : (
        <Button ref={removeRef} variant="outline" onClick={() => setConfirming(true)}>
          Remove this group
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
