"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PRIVACY_LIMITS, type PrivacySettings } from "@/lib/privacy/notice";
import {
  type PrivacySettingsState,
  savePrivacySettingsAction,
} from "./actions";

export function PrivacySettingsForm({
  settings,
}: {
  settings: PrivacySettings;
}) {
  const [state, formAction, pending] = useActionState<
    PrivacySettingsState,
    FormData
  >(savePrivacySettingsAction, {});
  const shown = state.values ?? {
    contact: settings.contact ?? "",
    policyUrl: settings.policyUrl ?? "",
  };
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.fieldErrors?.contact)
      document.getElementById("privacy-contact")?.focus();
    else if (state.fieldErrors?.policyUrl)
      document.getElementById("privacy-policy-url")?.focus();
  }, [state]);
  const err = (key: "contact" | "policyUrl", id: string) =>
    state.fieldErrors?.[key] ? (
      <p id={`${id}-error`} className="text-sm text-destructive">
        {state.fieldErrors[key]}
      </p>
    ) : null;
  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="privacy-contact">
            Who to contact with questions (optional)
          </Label>
          <Input
            id="privacy-contact"
            name="contact"
            maxLength={PRIVACY_LIMITS.contact}
            key={`contact-${JSON.stringify(state.values ?? null)}`}
            defaultValue={shown.contact}
            placeholder="For example: privacy@example.com or Jo Smith in People team"
            aria-describedby={
              state.fieldErrors?.contact
                ? "privacy-contact-hint privacy-contact-error"
                : "privacy-contact-hint"
            }
            aria-invalid={state.fieldErrors?.contact ? true : undefined}
          />
          <p
            id="privacy-contact-hint"
            className="text-xs text-muted-foreground"
          >
            Left blank, the notice tells people to ask whoever sent them the
            survey.
          </p>
          {err("contact", "privacy-contact")}
        </div>
        <div className="space-y-2">
          <Label htmlFor="privacy-policy-url">
            Link to your privacy policy (optional)
          </Label>
          <Input
            id="privacy-policy-url"
            name="policyUrl"
            type="url"
            maxLength={PRIVACY_LIMITS.policyUrl}
            key={`url-${JSON.stringify(state.values ?? null)}`}
            defaultValue={shown.policyUrl}
            placeholder="https://"
            aria-describedby={
              state.fieldErrors?.policyUrl
                ? "privacy-policy-url-error"
                : undefined
            }
            aria-invalid={state.fieldErrors?.policyUrl ? true : undefined}
          />
          {err("policyUrl", "privacy-policy-url")}
        </div>
        {/* Not disabled while saving: a disabled button drops keyboard focus. */}
      <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : "Save privacy notice"}
        </Button>
      </form>
      <p id="privacy-status" role="status" tabIndex={-1} className="text-sm outline-none focus-visible:outline-2 focus-visible:outline-ring" data-testid="privacy-status">
        {state.error ? (
          <span className="text-destructive">{state.error}</span>
        ) : (
          (state.message ?? "")
        )}
      </p>
    </div>
  );
}
