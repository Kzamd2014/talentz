"use client";

import { useActionState, useEffect, useRef } from "react";
import { ConfirmButton } from "@/app/dashboard/plans/plan-forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDomainAction, type DomainState, removeDomainAction, verifyDomainAction } from "./domain-actions";

export const DOMAINS_HEADING_ID = "domains-heading";

/** The result of pressing a button, read out as it appears. */
function Result({ id, state, pending }: { id: string; state: DomainState; pending: boolean }) {
  return (
    <p id={id} role="status" className="text-sm" data-testid={id}>
      {/* Empty while it runs, so the same answer twice is read out twice. */}
      {pending ? null : state.error ? <span className="text-destructive">{state.error}</span> : state.message}
    </p>
  );
}

export function AddDomainForm({ full }: { full: string | null }) {
  const [state, action, pending] = useActionState<DomainState, FormData>(addDomainAction, {});
  const wasFull = useRef(full);
  useEffect(() => {
    // Adding the last one takes the field away, so move focus to the heading.
    if (full && !wasFull.current) document.getElementById(DOMAINS_HEADING_ID)?.focus();
    wasFull.current = full;
  }, [full]);
  if (full) {
    return (
      <div className="space-y-2">
        <p className="text-sm">{full}</p>
        <Result id="domain-status" state={state} pending={pending} />
      </div>
    );
  }
  return (
    <form action={action} className="space-y-3" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-2">
        <Label htmlFor="domain">Email domain</Label>
        <p id="domain-hint" className="text-sm text-muted-foreground">
          The part of your work email after the @, such as example.com.
        </p>
        <Input
          id="domain"
          name="domain"
          className="max-w-sm"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state.error ? state.value : ""}
          aria-describedby="domain-hint domain-status"
          aria-invalid={state.error ? true : undefined}
          required
        />
      </div>
      <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
        {pending ? "Adding…" : "Add domain"}
      </Button>
      <Result id="domain-status" state={state} pending={pending} />
    </form>
  );
}

/**
 * The check button, until the domain is proved. It stays on the page when the
 * button goes, so the result is still read out and focus isn't lost.
 */
export function VerifyDomainForm({ id, domain, proved }: { id: string; domain: string; proved: boolean }) {
  const [state, action, pending] = useActionState<DomainState, FormData>(verifyDomainAction, {});
  const result = useRef<HTMLDivElement>(null);
  // Effects run again when a cached page is shown again: move focus only for a new answer.
  const last = useRef(state);
  useEffect(() => {
    if (last.current === state) return;
    last.current = state;
    if (state.message) result.current?.focus();
  }, [state]);
  return (
    <form action={action} className="space-y-2" onSubmit={(e) => pending && e.preventDefault()}>
      <input type="hidden" name="id" value={id} />
      {proved ? null : (
        <Button type="submit" size="sm" aria-disabled={pending || undefined}>
          {pending ? "Looking…" : "Check the record"}
          <span className="sr-only"> for {domain}</span>
        </Button>
      )}
      <div ref={result} tabIndex={-1} className="outline-none">
        <Result id={`verify-${id}`} state={state} pending={pending} />
      </div>
    </form>
  );
}

export function RemoveDomainButton({ id, domain, proved }: { id: string; domain: string; proved: boolean }) {
  return (
    <ConfirmButton
      id={`remove-domain-${id}`}
      question={proved ? `Remove ${domain}? Company sign-in stops working for addresses at ${domain}. People can still sign in with an email link.` : `Remove ${domain}?`}
      label="Remove"
      labelContext={domain}
      confirmLabel="Yes, remove"
      run={() => removeDomainAction(id)}
      doneFocusId={DOMAINS_HEADING_ID}
      doneMessage={`${domain} was removed.`}
    />
  );
}
