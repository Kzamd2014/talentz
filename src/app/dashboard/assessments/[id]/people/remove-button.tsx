"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { removePersonAction } from "../invite-actions";

export function RemoveButton({ assessmentId, inviteId, email }: { assessmentId: string; inviteId: string; email: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Remove ${email}`}
      onClick={() => start(() => removePersonAction(assessmentId, inviteId))}
    >
      Remove
    </Button>
  );
}
