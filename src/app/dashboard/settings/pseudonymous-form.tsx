"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { type PseudonymousState, setPseudonymousAction } from "./actions";

/** One switch for owners: on shows codes everywhere, off shows names again. */
export function PseudonymousForm({ on }: { on: boolean }) {
  const [state, formAction, pending] = useActionState<PseudonymousState, FormData>(setPseudonymousAction, {});
  return (
    <div className="space-y-3">
      <p className="text-sm" data-testid="pseudonymous-state">
        Pseudonymous mode is <strong>{on ? "on" : "off"}</strong>.
      </p>
      <form action={formAction}>
        <input type="hidden" name="pseudonymous" value={on ? "off" : "on"} />
        <Button type="submit" variant={on ? "outline" : "default"} aria-disabled={pending || undefined}>
          {pending ? "Saving…" : on ? "Turn off pseudonymous mode" : "Turn on pseudonymous mode"}
        </Button>
      </form>
      <p id="pseudonymous-status" role="status" className="text-sm" data-testid="pseudonymous-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}
