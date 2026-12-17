"use client";

import { useState, useTransition } from "react";
import { AddGoalButton } from "@/components/report/add-goal-button";
import { Button } from "@/components/ui/button";
import { addGoalFromLinkAction, setReportSharingAction } from "./actions";

/** Share the report with the manager, or stop. Off until the person turns it on. */
export function ShareReport({ token, shared }: { token: string; shared: boolean }) {
  const [state, setState] = useState<{ shared: boolean; message?: string; error?: string }>({ shared });
  const [pending, start] = useTransition();
  const toggle = () =>
    !pending &&
    start(async () => {
      const result = await setReportSharingAction(token, !state.shared);
      setState((s) => ({ shared: result.shared ?? s.shared, message: result.message, error: result.error }));
    });
  return (
    <div className="space-y-2">
      <p className="text-sm" data-testid="report-sharing">
        {state.shared ? "Your manager can see this report." : "Only you and your people team can see this report."}
      </p>
      <Button type="button" variant="outline" onClick={toggle} aria-disabled={pending || undefined}>
        {state.shared ? "Stop sharing with my manager" : "Share with my manager"}
      </Button>
      <p role="status" className={state.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {state.error ?? state.message ?? ""}
      </p>
    </div>
  );
}

export function AddGoalFromLink({ token, competencyId, name }: { token: string; competencyId: string; name: string }) {
  return <AddGoalButton name={name} action={() => addGoalFromLinkAction(token, competencyId)} />;
}
