"use client";

import { useActionState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  INFLUENCE_WORDS,
  STAKEHOLDER_LIMITS,
  type StakeholderField,
  SUPPORT_WORDS,
} from "@/lib/stakeholders/validate";
import type { StakeholderFormState } from "./actions";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive";

type Values = Record<StakeholderField, string>;
const EMPTY: Values = {
  name: "",
  group: "",
  notes: "",
  influence: "",
  support: "",
  action: "",
  actionOwner: "",
};

export function StakeholderForm({
  action,
  values,
  submitLabel,
  idPrefix = "stakeholder",
  keepBlankName = false,
}: {
  action: (
    prev: StakeholderFormState,
    form: FormData,
  ) => Promise<StakeholderFormState>;
  values?: Values;
  submitLabel: string;
  idPrefix?: string;
  /** Pseudonymous mode, editing: the name isn't shown, and blank keeps it. */
  keepBlankName?: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    StakeholderFormState,
    FormData
  >(action, {});
  const shown = state.values ?? values ?? EMPTY;
  const fieldId = (f: StakeholderField) => `${idPrefix}-${f}`;
  const invalid = (f: StakeholderField) =>
    state.fieldErrors?.[f]
      ? { "aria-invalid": true, "aria-describedby": `${fieldId(f)}-error` }
      : {};
  const error = (f: StakeholderField) =>
    state.fieldErrors?.[f] ? (
      <p id={`${fieldId(f)}-error`} className="text-sm text-destructive">
        {state.fieldErrors[f]}
      </p>
    ) : null;

  // After a refused save, go to the first field to fix. After an add, start again at the name.
  useEffect(() => {
    const order: StakeholderField[] = [
      "name",
      "group",
      "influence",
      "support",
      "notes",
      "action",
      "actionOwner",
    ];
    const first = order.find((f) => state.fieldErrors?.[f]);
    if (first) document.getElementById(fieldId(first))?.focus();
    else if (state.message) document.getElementById(fieldId("name"))?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <div className="space-y-3">
      <form
        action={formAction}
        className="space-y-5"
        noValidate
        key={`${state.saved ?? 0}-${JSON.stringify(state.values ?? null)}`}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={fieldId("name")}>{keepBlankName ? "New name or role (optional)" : "Name or role"}</Label>
            <Input
              id={fieldId("name")}
              name="name"
              required={!keepBlankName}
              maxLength={STAKEHOLDER_LIMITS.name}
              defaultValue={shown.name}
              placeholder={keepBlankName ? undefined : "For example: Head of Sales"}
              {...invalid("name")}
              {...(keepBlankName
                ? {
                    "aria-describedby": [`${fieldId("name")}-hint`, state.fieldErrors?.name ? `${fieldId("name")}-error` : ""]
                      .filter(Boolean)
                      .join(" "),
                  }
                : {})}
            />
            {keepBlankName ? (
              <p id={`${fieldId("name")}-hint`} className="text-sm text-muted-foreground">
                Hidden in pseudonymous mode. Leave blank to keep it, or type a new one to replace it.
              </p>
            ) : null}
            {error("name")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={fieldId("group")}>Group (optional)</Label>
            <Input
              id={fieldId("group")}
              name="group"
              maxLength={STAKEHOLDER_LIMITS.group}
              defaultValue={shown.group}
              {...invalid("group")}
            />
            {error("group")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={fieldId("influence")}>
              Influence over the change
            </Label>
            <select
              id={fieldId("influence")}
              name="influence"
            required
              className={selectClass}
              defaultValue={shown.influence}
              {...invalid("influence")}
            >
              <option value="" disabled>
                Choose
              </option>
              {INFLUENCE_WORDS.map((w, n) => (
                <option key={w} value={n + 1}>
                  {n + 1}: {w}
                </option>
              ))}
            </select>
            {error("influence")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={fieldId("support")}>Where they stand</Label>
            <select
              id={fieldId("support")}
              name="support"
            required
              className={selectClass}
              defaultValue={shown.support}
              {...invalid("support")}
            >
              <option value="" disabled>
                Choose
              </option>
              {SUPPORT_WORDS.map((w, n) => (
                <option key={w} value={n + 1}>
                  {n + 1}: {w}
                </option>
              ))}
            </select>
            {error("support")}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={fieldId("notes")}>Notes (optional)</Label>
          <Textarea
            id={fieldId("notes")}
            name="notes"
            rows={2}
            maxLength={STAKEHOLDER_LIMITS.notes}
            defaultValue={shown.notes}
            aria-describedby={state.fieldErrors?.notes ? `${fieldId("notes")}-error ${fieldId("notes")}-hint` : `${fieldId("notes")}-hint`}
            aria-invalid={state.fieldErrors?.notes ? true : undefined}
          />
          <p id={`${fieldId("notes")}-hint`} className="text-xs text-muted-foreground">
            For your own planning. Don&apos;t record what anyone said in a survey.
          </p>
          {error("notes")}
        </div>
        <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
          <div className="space-y-2">
            <Label htmlFor={fieldId("action")}>Planned action (optional)</Label>
            <Input
              id={fieldId("action")}
              name="action"
              maxLength={STAKEHOLDER_LIMITS.action}
              defaultValue={shown.action}
              placeholder="For example: Meet one to one before launch"
              {...invalid("action")}
            />
            {error("action")}
          </div>
          <div className="space-y-2">
            <Label htmlFor={fieldId("actionOwner")}>
              Action owner (optional)
            </Label>
            <Input
              id={fieldId("actionOwner")}
              name="actionOwner"
              maxLength={STAKEHOLDER_LIMITS.actionOwner}
              defaultValue={shown.actionOwner}
              {...invalid("actionOwner")}
            />
            {error("actionOwner")}
          </div>
        </div>
        <Button type="submit" busy={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </form>
      <p role="status" className="text-sm" data-testid={`${idPrefix}-status`}>
        {state.errors?.length ? (
          <span className="text-destructive">
            Please fix{" "}
            {state.errors.length === 1
              ? "1 problem"
              : `${state.errors.length} problems`}
            : {state.errors.join(" ")}
          </span>
        ) : (
          (state.message ?? "")
        )}
      </p>
    </div>
  );
}
