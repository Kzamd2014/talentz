"use client";

import { useActionState } from "react";
import { ConfirmButton } from "@/app/dashboard/plans/plan-forms";
import { Button } from "@/components/ui/button";
import { disconnectDirectoryAction, startConnectionAction, type StartState } from "./actions";

export function ConnectButton({ provider, label }: { provider: string; label: string }) {
  const [state, action, pending] = useActionState<StartState, FormData>(startConnectionAction, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="provider" value={provider} />
      <Button type="submit" variant="outline" className="h-auto min-h-11 max-w-full shrink whitespace-normal" aria-disabled={pending || undefined} onClick={(e) => pending && e.preventDefault()}>
        {pending ? "Opening…" : label}
      </Button>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

export function DisconnectButton({ name }: { name: string }) {
  return (
    <ConfirmButton
      id="disconnect-directory"
      question={`Disconnect ${name}? Talentz deletes its access straight away. People already on your list stay.`}
      label="Disconnect"
      confirmLabel="Yes, disconnect"
      pendingLabel="Disconnecting…"
      run={disconnectDirectoryAction}
      doneFocusId="connections-heading"
      doneMessage={`${name[0].toUpperCase()}${name.slice(1)} is disconnected and the saved access is deleted.`}
    />
  );
}
