"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SOCIAL_PROVIDER_LABELS, type SocialProvider } from "@/lib/auth/social";
import { requestSignInLink, signInWithProvider, type SignInState } from "./actions";
import { ProviderIcon } from "./provider-icon";
import { Turnstile } from "./turnstile";

export function SignInForm({
  providers,
  providerError,
  turnstileSiteKey,
  company = false,
}: {
  providers: SocialProvider[];
  /** Why a Google or Microsoft sign-in came back unfinished. */
  providerError?: string;
  /** Set when the optional bot check is on. */
  turnstileSiteKey?: string;
  /** Whether any organization here uses its own sign-in service. */
  company?: boolean;
}) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(
    requestSignInLink,
    {},
  );
  const [providerPending, startProvider] = useTransition();
  const [chosen, setChosen] = useState<SocialProvider | null>(null);
  const [startError, setStartError] = useState<{ message: string } | undefined>();
  const [checkFailed, setCheckFailed] = useState<{ code?: string } | null>(null);
  const notice = startError?.message ?? providerError;
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const busy = pending || providerPending;

  // A message on arrival, or after a failed start, takes focus so screen
  // readers announce it and keyboard users don't lose their place.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice, startError]);

  function signInWith(provider: SocialProvider) {
    if (busy) return;
    setChosen(provider);
    setStartError(undefined);
    startProvider(async () => {
      const result = await signInWithProvider(provider);
      if (result?.error) setStartError({ message: result.error });
    });
  }

  return (
    <div className="space-y-4">
      {notice ? (
        <p
          ref={noticeRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          {notice}
        </p>
      ) : null}
      {providers.length > 0 || company ? (
        <>
          <div className="space-y-2">
            {providers.map((provider) => (
              <Button
                key={provider}
                type="button"
                variant="outline"
                className="w-full aria-disabled:opacity-50"
                // aria-disabled rather than disabled, so focus stays on the button.
                aria-disabled={busy || undefined}
                onClick={() => signInWith(provider)}
              >
                <ProviderIcon provider={provider} />
                {providerPending && chosen === provider
                  ? `Opening ${SOCIAL_PROVIDER_LABELS[provider]}…`
                  : `Sign in with ${SOCIAL_PROVIDER_LABELS[provider]}`}
              </Button>
            ))}
            {company ? (
              <Button asChild variant="outline" className="w-full">
                <Link href="/sign-in/company">Use company sign-in</Link>
              </Button>
            ) : null}
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
            or use your email
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </div>
        </>
      ) : null}
      <form
        action={formAction}
        onSubmit={(event) => {
          if (busy) event.preventDefault();
        }}
        className="space-y-4"
        noValidate
      >
        <div className="space-y-2">
          <Label htmlFor="email">Work email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            defaultValue={state.email}
            aria-invalid={state.error ? true : undefined}
            aria-describedby={state.error ? "email-error" : "email-hint"}
          />
          {state.error ? (
            <p id="email-error" role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : (
            <p id="email-hint" className="text-sm text-muted-foreground">
              We&apos;ll email you a link to sign in.
            </p>
          )}
        </div>
        {turnstileSiteKey ? (
          <Turnstile
            siteKey={turnstileSiteKey}
            resetKey={state}
            onLoadError={(code) => setCheckFailed({ code })}
            onReady={() => setCheckFailed(null)}
          />
        ) : null}
        {checkFailed ? (
          <p role="alert" className="text-sm text-destructive">
            The security check didn&apos;t load, so we can&apos;t send an email link. Check your connection, try another browser
            {providers.length > 0 ? ", or sign in with an account above" : ""}.
            {checkFailed.code ? ` (Error code ${checkFailed.code}.)` : null}
          </p>
        ) : null}
        {state.formError ? (
          <p role="alert" className="text-sm text-destructive">
            {state.formError}
          </p>
        ) : null}
        <Button
          type="submit"
          className="w-full aria-disabled:opacity-50"
          aria-disabled={busy || undefined}
        >
          {pending ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>
    </div>
  );
}
