"use client";

import { createContext, type ReactNode, useActionState, useContext, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  cancelColleagueInviteAction,
  type ColleagueState,
  inviteColleagueAction,
  makeOwnerAction,
  removeColleagueAction,
} from "./colleague-actions";

export const COLLEAGUES_HEADING_ID = "colleagues-heading";
const ROLE_ERROR = "Choose practitioner or manager.";

const Announce = createContext<(message: string) => void>(() => {});

/**
 * Holds one status line for the Colleagues section. After a change the row
 * (and its button) may disappear, so the outcome is announced here and focus
 * moves to the section heading instead of being lost.
 */
export function ColleagueChanges({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState("");
  const announce = (text: string) => {
    setMessage(text);
    document.getElementById(COLLEAGUES_HEADING_ID)?.focus();
  };
  return (
    <Announce.Provider value={announce}>
      {children}
      <p role="status" className="text-sm" data-testid="colleague-change-status">
        {message}
      </p>
    </Announce.Provider>
  );
}

export function InviteColleagueForm() {
  const [state, formAction, pending] = useActionState<ColleagueState, FormData>(inviteColleagueAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={formAction} className="space-y-3" noValidate>
      <div className="space-y-2">
        <Label htmlFor="colleague-email">Colleague&apos;s work email</Label>
        <div>
          <Input
            id="colleague-email"
            name="email"
            type="email"
            autoComplete="off"
            className="max-w-sm"
            defaultValue={state.ok ? "" : state.email}
            aria-describedby="colleague-email-hint colleague-email-status"
            aria-invalid={state.error && state.error !== ROLE_ERROR ? true : undefined}
            required
          />
        </div>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">What they can do</legend>
        <RoleChoice
          value="practitioner"
          label="Practitioner"
          hint="Works on assessments, reports, change projects and plans, like you."
          defaultChecked={state.role !== "manager"}
        />
        <RoleChoice
          value="manager"
          label="Manager"
          hint="Sees only their own teams' results, once 5 or more people have answered. Never individual comments or who answered."
          defaultChecked={state.role === "manager"}
        />
      </fieldset>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Sending…" : "Send invite"}
      </Button>
      <p id="colleague-email-status" role="status" className="text-sm" data-testid="colleague-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : state.message}
      </p>
    </form>
  );
}

function RoleChoice({ value, label, hint, defaultChecked }: { value: string; label: string; hint: string; defaultChecked: boolean }) {
  const id = `colleague-role-${value}`;
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-2 rounded-md p-1">
      <input
        type="radio"
        id={id}
        name="role"
        value={value}
        defaultChecked={defaultChecked}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />
      <span>
        <span id={`${id}-label`} className="text-sm font-medium">
          {label}
        </span>
        <span id={`${id}-hint`} className="block text-sm text-muted-foreground">
          {hint}
        </span>
      </span>
    </label>
  );
}

const RUN = { remove: removeColleagueAction, "make-owner": makeOwnerAction, cancel: cancelColleagueInviteAction };
const DONE = {
  remove: (who: string) => `${who} was removed.`,
  "make-owner": (who: string) => `${who} is now an owner.`,
  cancel: (who: string) => `The invite to ${who} was withdrawn.`,
};

/** A short button for an owner action. The email is in its name for screen readers only, so it can wrap on phones. */
export function MemberButton({
  label,
  action,
  id,
  email,
  variant = "outline",
}: {
  label: string;
  action: keyof typeof RUN;
  id: string;
  email: string;
  variant?: "outline" | "ghost";
}) {
  const announce = useContext(Announce);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant={variant}
        aria-disabled={pending || undefined}
        onClick={() =>
          !pending &&
          start(async () => {
            const result = await RUN[action](id);
            setError(result.error);
            if (result.ok) announce(DONE[action](email));
          })
        }
      >
        {label}
        <span className="sr-only"> {email}</span>
      </Button>
      {error ? (
        <span role="alert" className="max-w-xs text-right text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}
