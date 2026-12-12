"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { startDemo } from "./actions";

export function DemoButton() {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="space-y-2">
      <Button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await startDemo();
            if (result?.error) setError(result.error);
          })
        }
      >
        {pending ? "Setting up your demo…" : "Try the demo"}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
