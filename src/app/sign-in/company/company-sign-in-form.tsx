"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type CompanySignInState, startCompanySignIn } from "./actions";

export function CompanySignInForm() {
  const [state, action, pending] = useActionState<CompanySignInState, FormData>(startCompanySignIn, {});
  return (
    <form action={action} className="space-y-4" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-2">
        <Label htmlFor="company-email">Work email</Label>
        <Input
          id="company-email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state.email}
          aria-describedby="company-email-hint company-email-error"
          aria-invalid={state.error ? true : undefined}
          required
        />
        <p id="company-email-hint" className="text-sm text-muted-foreground">
          We use it to find your organization&apos;s sign-in page.
        </p>
        <p id="company-email-error" role="alert" className="text-sm text-destructive empty:hidden">
          {pending ? null : state.error}
        </p>
      </div>
      <Button type="submit" className="w-full" aria-disabled={pending || undefined}>
        {pending ? "Opening your sign-in page…" : "Continue"}
      </Button>
    </form>
  );
}
