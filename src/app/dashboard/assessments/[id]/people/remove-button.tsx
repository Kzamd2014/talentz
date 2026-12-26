"use client";

import { useEffect, useRef, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { focusFirst } from "@/lib/list-focus";
import { removePersonAction } from "../invite-actions";

export function RemoveButton({ assessmentId, inviteId, email }: { assessmentId: string; inviteId: string; email: string }) {
  const [pending, start] = useTransition();
  // This button goes with its row, so the next row's button takes over, or the list's heading.
  const next = useRef<string[]>(null);
  useEffect(
    () => () => {
      if (next.current) focusFirst(...next.current);
    },
    [],
  );
  return (
    <Button
      id={`remove-${inviteId}`}
      data-remove-person
      variant="ghost"
      size="sm"
      busy={pending}
      aria-label={`Remove ${email}`}
      onClick={(event) => {
        const all = [...document.querySelectorAll("[data-remove-person]")];
        const at = all.indexOf(event.currentTarget);
        next.current = [...all.slice(at + 1), ...all.slice(0, at).reverse()].map((b) => b.id).concat("invited-heading");
        start(() => removePersonAction(assessmentId, inviteId));
      }}
    >
      Remove
    </Button>
  );
}
