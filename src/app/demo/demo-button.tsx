"use client";

import { type ReactNode, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { startDemo } from "./actions";

/** "Try the demo", as a practitioner or as a manager. */
export function DemoButton({ children }: { children?: ReactNode } = {}) {
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<"practitioner" | "manager">("practitioner");
  const [error, setError] = useState("");
  const go = (view: "practitioner" | "manager") => {
    if (pending) return;
    setWhich(view);
    start(async () => {
      const result = await startDemo(view);
      if (result?.error) setError(result.error);
    });
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-3">
        <Button type="button" aria-disabled={pending || undefined} onClick={() => go("practitioner")}>
          {pending && which === "practitioner" ? "Setting up your demo…" : "Try the demo"}
        </Button>
        <Button type="button" variant="outline" aria-disabled={pending || undefined} onClick={() => go("manager")}>
          {pending && which === "manager" ? "Setting up your demo…" : "Try it as a manager"}
        </Button>
        {children}
      </div>
      <p role="status" className="sr-only">
        {pending ? "Setting up your demo…" : ""}
      </p>
      <p className="text-sm text-muted-foreground">The manager view shows what a team&apos;s manager sees: their team only, never who answered.</p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
