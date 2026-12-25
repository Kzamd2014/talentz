"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ConfirmButton } from "@/app/dashboard/plans/plan-forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { removeServiceAction, requireServiceAction, saveServiceAction, type ServiceState, startTrialAction, switchServiceAction, unlinkServiceAction } from "./service-actions";

export function ServiceForm({ issuer, clientId, saved, on }: { issuer: string; clientId: string; saved: boolean; on: boolean }) {
  const [state, action, pending] = useActionState<ServiceState, FormData>(saveServiceAction, {});
  const wrong = (field: ServiceState["field"]) => (state.error && state.field === field ? true : undefined);
  return (
    <form action={action} className="space-y-4" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-2">
        <Label htmlFor="issuer">Service address (issuer)</Label>
        <Input
          id="issuer"
          name="issuer"
          type="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://example.okta.com"
          defaultValue={state.error ? (state.issuer ?? issuer) : issuer}
          aria-invalid={wrong("issuer")}
          aria-describedby="service-status"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="client-id">Client ID</Label>
        <Input
          id="client-id"
          name="clientId"
          autoComplete="off"
          spellCheck={false}
          defaultValue={state.error ? (state.clientId ?? clientId) : clientId}
          aria-invalid={wrong("clientId")}
          aria-describedby="service-status"
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="client-secret">Client secret</Label>
        <Input
          id="client-secret"
          name="clientSecret"
          type="password"
          autoComplete="new-password"
          aria-invalid={wrong("clientSecret")}
          aria-describedby="client-secret-hint service-status"
          required={!saved}
        />
        <p id="client-secret-hint" className="text-sm text-muted-foreground">
          {saved ? "Saved. Leave this empty to keep it. " : ""}It is stored encrypted and never shown again.
        </p>
      </div>
      {on ? <p className="text-sm font-medium">Saving turns company sign-in off until you try the new settings. People can use email links meanwhile.</p> : null}
      <Button type="submit" variant={saved ? "outline" : "default"} aria-disabled={pending || undefined}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
      <p id="service-status" role="status" className="text-sm" data-testid="service-status">
        {pending ? null : state.error ? <span className="text-destructive">{state.error}</span> : saved ? state.message : null}
      </p>
    </form>
  );
}

/** A button that runs something and says what went wrong beside it. */
function RunButton({ label, busy, variant, run }: { label: string; busy: string; variant?: "outline"; run: () => Promise<{ error?: string } | undefined> }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="space-y-2">
      <Button
        variant={variant}
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          setError(undefined);
          start(async () => setError((await run())?.error));
        }}
      >
        {pending ? busy : label}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function TrialButton({ again }: { again: boolean }) {
  return <RunButton label={again ? "Try it again" : "Try signing in"} busy="Opening your service…" variant={again ? "outline" : undefined} run={startTrialAction} />;
}

export function SwitchButton({ on }: { on: boolean }) {
  // The words above change with it: say them, since the button keeps focus.
  const said = useRef(on);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (said.current === on) return;
    said.current = on;
    setMessage(on ? "Company sign-in is on." : "Company sign-in is off.");
  }, [on]);
  return (
    <>
      <RunButton label={on ? "Turn off company sign-in" : "Turn on company sign-in"} busy={on ? "Turning off…" : "Turning on…"} variant={on ? "outline" : undefined} run={() => switchServiceAction(!on)} />
      <p role="status" className="sr-only">
        {message}
      </p>
    </>
  );
}

export function RequireButton({ required, covered }: { required: boolean; covered: number }) {
  return required ? (
    <ConfirmButton
      id="make-optional"
      question="Make company sign-in optional? Everyone can use email links again."
      label="Make it optional again"
      confirmLabel="Yes, make it optional"
      pendingLabel="Saving…"
      run={() => requireServiceAction(false)}
      doneFocusId="require-heading"
      doneMessage="Company sign-in is optional."
    />
  ) : (
    <ConfirmButton
      id="make-required"
      question={
        covered
          ? `Require company sign-in? ${covered === 1 ? "1 person" : `${covered.toLocaleString("en")} people`} can no longer use an email link, Google or Microsoft here, and anyone signed in that way has to sign in again now.`
          : "Require company sign-in? People who join at your proved domains can then sign in only this way."
      }
      label="Require company sign-in"
      confirmLabel="Yes, require it"
      pendingLabel="Saving…"
      run={() => requireServiceAction(true)}
      doneFocusId="require-heading"
      doneMessage="Company sign-in is required."
    />
  );
}

export function RemoveServiceButton() {
  return (
    <ConfirmButton
      id="remove-service"
      question="Remove company sign-in? The saved settings and links are deleted. Everyone can still sign in with an email link."
      label="Remove these settings"
      confirmLabel="Yes, remove"
      run={removeServiceAction}
      doneFocusId="service-heading"
      doneMessage="Company sign-in is removed."
    />
  );
}

export function UnlinkButton() {
  return (
    <ConfirmButton
      id="reset-links"
      question="Reset the links? The next time each person uses company sign-in, they are matched by their email address again."
      label="Reset the links"
      confirmLabel="Yes, reset"
      pendingLabel="Resetting…"
      run={unlinkServiceAction}
      doneFocusId="switch-heading"
      doneMessage="The links are reset."
    />
  );
}
