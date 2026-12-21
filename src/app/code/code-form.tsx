"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type CodeState, enterCodeAction } from "./actions";

export function CodeForm() {
  const [state, formAction, pending] = useActionState<CodeState, FormData>(enterCodeAction, {});
  const input = useRef<HTMLInputElement>(null);
  // After a code that didn't work, put the cursor back in the box.
  useEffect(() => {
    if (state.error) input.current?.focus();
  }, [state]);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="code">Your code</Label>
        <Input
          ref={input}
          id="code"
          name="code"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          placeholder="K7MQ2-XR4TB"
          className="h-12 text-center font-mono text-xl tracking-widest uppercase"
          defaultValue={state.code}
          key={state.code ?? ""}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "code-error code-hint" : "code-hint"}
          required
        />
        {state.error ? (
          <p id="code-error" role="alert" className="text-sm text-destructive" data-testid="code-error">
            {state.error}
          </p>
        ) : null}
        <p id="code-hint" className="text-sm text-muted-foreground">
          10 letters and numbers. Capitals, spaces and the dash don&apos;t matter.
        </p>
      </div>
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending ? "Checking…" : "Start"}
      </Button>
    </form>
  );
}
