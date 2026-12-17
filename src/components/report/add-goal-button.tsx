"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

export type GoalButtonState = { message?: string; error?: string };

/** Turn one 360 competency into a development plan goal. The outcome is said beside the button. */
export function AddGoalButton({ name, action }: { name: string; action: () => Promise<GoalButtonState> }) {
  const [state, setState] = useState<GoalButtonState>({});
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-disabled={pending || undefined}
        onClick={() => !pending && start(async () => setState(await action()))}
      >
        Add to plan<span className="sr-only">: {name}</span>
      </Button>
      <span role="status" className={state.error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {state.error ?? state.message ?? ""}
      </span>
    </span>
  );
}
