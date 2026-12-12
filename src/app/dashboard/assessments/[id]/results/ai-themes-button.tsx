"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { clearAiThemesAction, writeAiThemesAction } from "./ai-actions";

/** Write comment themes with the organization's AI, or go back to keyword themes. */
export function AiThemesButton({ assessmentId, hasAiThemes }: { assessmentId: string; hasAiThemes: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const run = (action: typeof writeAiThemesAction) =>
    start(async () => {
      setError("");
      const result = await action(assessmentId);
      if (result.error) setError(result.error);
      else router.refresh();
    });

  return (
    <div className="space-y-2 print:hidden">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(writeAiThemesAction)}>
          {pending ? "Working… this can take a minute" : hasAiThemes ? "Write themes again with AI" : "Write themes with AI"}
        </Button>
        {hasAiThemes ? (
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run(clearAiThemesAction)}>
            Use keyword themes instead
          </Button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive" data-testid="ai-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
