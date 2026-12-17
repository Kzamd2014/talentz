"use client";

import { useActionState, useEffect, useRef } from "react";
import { ConfirmButton } from "@/app/dashboard/plans/plan-forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type ApiKeyState, createApiKeyAction, revokeApiKeyAction } from "./api-key-actions";

export function CreateApiKeyForm() {
  const [state, formAction, pending] = useActionState<ApiKeyState, FormData>(createApiKeyAction, {});
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.fieldError) document.getElementById("api-key-name")?.focus();
    else if (state.key) document.getElementById("api-key-new")?.focus();
    else if (state.error) document.getElementById("api-key-status")?.focus();
  }, [state]);
  return (
    <div className="space-y-4">
      {state.key ? (
        <div id="api-key-new" tabIndex={-1} className="space-y-2 rounded-lg border border-primary p-4 outline-none" data-testid="api-key-new">
          <p className="text-sm font-medium">Your new key for {state.name}. Copy it now: it won&apos;t be shown again.</p>
          <code className="block break-all rounded bg-muted p-2 text-sm" data-testid="api-key-value">
            {state.key}
          </code>
        </div>
      ) : null}
      <form key={state.saved ?? 0} action={formAction} className="space-y-3" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="api-key-name">Key name</Label>
          <Input
            id="api-key-name"
            name="name"
            maxLength={80}
            aria-describedby={state.fieldError ? "api-key-name-error" : undefined}
            aria-invalid={state.fieldError ? true : undefined}
          />
          {state.fieldError ? (
            <p id="api-key-name-error" className="text-sm text-destructive">
              {state.fieldError}
            </p>
          ) : null}
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">What it can do</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="scope" value="read" defaultChecked className="size-4" /> Read only
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="scope" value="read_write" className="size-4" /> Read, and add or change people and teams
          </label>
        </fieldset>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Creating…" : "Create API key"}
        </Button>
        <p id="api-key-status" role="status" tabIndex={-1} className="text-sm outline-none">
          {state.error ? <span className="text-destructive">{state.error}</span> : ""}
        </p>
      </form>
    </div>
  );
}

/** Revoke a key after a second press; focus and an announcement follow, as for other removals. */
export function RevokeApiKeyButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      id={`revoke-${id}`}
      question={`Revoke ${name}? Systems using it stop working.`}
      label="Revoke"
      labelContext={name}
      confirmLabel="Yes, revoke"
      pendingLabel="Revoking…"
      run={() => revokeApiKeyAction(id)}
      doneFocusId="api-heading"
      doneMessage={`${name} revoked.`}
    />
  );
}
