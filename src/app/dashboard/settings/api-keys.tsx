"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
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

export function RevokeApiKeyButton({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(true)}>
        Revoke<span className="sr-only"> {name}</span>
      </Button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-sm">Revoke {name}? Systems using it stop working.</span>
      <Button
        type="button"
        size="sm"
        variant="destructive"
        aria-disabled={pending || undefined}
        onClick={() =>
          !pending &&
          start(async () => {
            const result = await revokeApiKeyAction(id);
            if (result.error) setError(result.error);
          })
        }
      >
        Yes, revoke
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>
        Keep it
      </Button>
      {error ? (
        <span role="status" className="text-sm text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}
