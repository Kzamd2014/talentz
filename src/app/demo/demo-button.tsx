"use client";

import { type ReactNode, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { startDemo } from "./actions";

type View = "practitioner" | "manager";

/** The two ways into the demo, each named by role with what that person sees. */
const CHOICES: { view: View; label: string; description: string }[] = [
  {
    view: "practitioner",
    label: "Try it as a talent practitioner",
    description: "Run surveys for your organization, read the results and comment themes, and build an action plan.",
  },
  {
    view: "manager",
    label: "Try it as a manager",
    description: "See your own team's results and shared development plans, but never who answered.",
  },
];

/** "Try the demo", as a talent practitioner or as a manager. */
export function DemoButton({ children }: { children?: ReactNode } = {}) {
  const [pending, start] = useTransition();
  const [which, setWhich] = useState<View>("practitioner");
  const [error, setError] = useState("");
  const go = (view: View) => {
    if (pending) return;
    setWhich(view);
    start(async () => {
      const result = await startDemo(view);
      if (result?.error) setError(result.error);
    });
  };
  return (
    <div className="space-y-4">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {CHOICES.map(({ view, label, description }) => (
          <div key={view} className="space-y-2">
            <Button
              type="button"
              className="w-full"
              variant={view === "practitioner" ? "default" : "outline"}
              aria-disabled={pending || undefined}
              aria-describedby={`demo-${view}-desc`}
              onClick={() => go(view)}
            >
              {pending && which === view ? "Setting up your demo…" : label}
            </Button>
            <p id={`demo-${view}-desc`} className="text-sm text-muted-foreground">
              {description}
            </p>
          </div>
        ))}
      </div>
      {children ? <div className="flex flex-wrap gap-3">{children}</div> : null}
      <p role="status" className="sr-only">
        {pending ? "Setting up your demo…" : ""}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
