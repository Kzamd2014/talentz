"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { LanguageCode } from "@/lib/i18n/languages";
import type { RespondentWords } from "@/lib/i18n/respondent";
import { type CodeState, enterCodeAction } from "./actions";

export function CodeForm({ words, language }: { words: RespondentWords; language: LanguageCode }) {
  const [state, formAction, pending] = useActionState<CodeState, FormData>(enterCodeAction, {});
  const input = useRef<HTMLInputElement>(null);
  // After a code that didn't work, put the cursor back in the box.
  useEffect(() => {
    if (state.error) input.current?.focus();
    // After "#", so the language stays in the browser.
    // A full page load, so the survey page sees it from the start.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    if (state.open) window.location.assign(`${state.open}#lang=${language}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="code">{words.codeLabel}</Label>
        <Input
          ref={input}
          id="code"
          dir="ltr"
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
            {words[state.error]}
          </p>
        ) : null}
        <p id="code-hint" className="text-sm text-muted-foreground">
          {words.codeHint}
        </p>
      </div>
      <Button type="submit" className="h-11 w-full" busy={pending} disabled={Boolean(state.open)}>
        {pending || state.open ? words.codeChecking : words.codeStart}
      </Button>
    </form>
  );
}
