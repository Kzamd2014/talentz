"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ChannelSettingsView } from "@/lib/data/channels";
import { type ChannelSettingsState, saveChannelSettingsAction, sendTestMessageAction, type TestMessageState } from "./actions";

const KINDS = [
  { value: "none", label: "Off" },
  { value: "slack", label: "Slack" },
  { value: "teams", label: "Microsoft Teams" },
] as const;

type Target = "team" | "practitioners";

/** Owners set Slack or Teams incoming webhooks. Saved addresses show masked only. */
export function ChannelSettingsForm({ view }: { view: ChannelSettingsView }) {
  const [state, formAction, pending] = useActionState<ChannelSettingsState, FormData>(saveChannelSettingsAction, {});
  const [kind, setKind] = useState<string>(view.kind ?? "none");
  const [sendingTo, setSendingTo] = useState<Target | null>(null);
  const [tested, setTested] = useState<{ target: Target; result: TestMessageState } | null>(null);

  // After a refused save, move focus to the first field that needs fixing, as the other settings forms do.
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    // React resets the form after every action, which unticks controlled radios; put the choice back.
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name="kindChoice"]')) r.checked = r.value === kind;
    const e = state.fieldErrors;
    if (e?.kind) document.querySelector<HTMLInputElement>('input[name="kindChoice"]')?.focus();
    else if (e?.team) document.getElementById("channel-team")?.focus();
    else if (e?.practitioners) document.getElementById("channel-practitioners")?.focus();
  }, [state, kind]);

  async function sendTest(target: Target) {
    if (sendingTo) return;
    setSendingTo(target);
    try {
      setTested({ target, result: await sendTestMessageAction(target) });
    } finally {
      setSendingTo(null);
    }
  }

  const err = (key: "kind" | Target) =>
    state.fieldErrors?.[key] ? (
      <p id={`channel-${key}-error`} className="text-sm text-destructive">
        {state.fieldErrors[key]}
      </p>
    ) : null;

  const address = (key: Target, label: string, short: string, hint: string, saved: string | null) => (
    <div className="space-y-2">
      <Label htmlFor={`channel-${key}`}>{label}</Label>
      <Input
        id={`channel-${key}`}
        name={key}
        type="url"
        autoComplete="off"
        key={`${key}-${JSON.stringify(state.values ?? null)}`}
        defaultValue={state.values?.[key] ?? ""}
        placeholder="https://…"
        aria-describedby={`channel-${key}-hint${state.fieldErrors?.[key] ? ` channel-${key}-error` : ""}`}
        aria-invalid={state.fieldErrors?.[key] ? true : undefined}
      />
      <p id={`channel-${key}-hint`} className="text-xs text-muted-foreground">
        {hint}
        {saved ? ` Saved: ${saved}. Paste a new address to replace it, or leave this blank to keep it.` : ""}
      </p>
      {err(key)}
      {saved ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name={key === "team" ? "removeTeam" : "removePractitioners"} className="size-4" />
              Remove the saved {short} address
            </label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-disabled={sendingTo ? true : undefined}
              onClick={() => sendTest(key)}
            >
              {sendingTo === key ? "Sending…" : `Send a test message to the ${short}`}
            </Button>
          </div>
          <p
            role="status"
            className={tested?.target === key && !tested.result.ok ? "text-sm text-destructive" : "text-sm"}
            data-testid={`channel-test-${key}`}
          >
            {tested?.target === key ? tested.result.message : ""}
          </p>
        </div>
      ) : null}
    </div>
  );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      <fieldset className="space-y-2" aria-describedby={state.fieldErrors?.kind ? "channel-kind-error" : undefined}>
        <legend className="text-sm font-medium">Where to post</legend>
        {/* The choice is sent from state, so a form reset can never send "Off" by mistake and remove the addresses. */}
        <input type="hidden" name="kind" value={kind} />
        <div className="flex flex-wrap gap-4">
          {KINDS.map((k) => (
            <label key={k.value} className="flex items-center gap-2 text-sm">
              <input type="radio" name="kindChoice" value={k.value} checked={kind === k.value} onChange={() => setKind(k.value)} className="size-4" />
              {k.label}
            </label>
          ))}
        </div>
        {err("kind")}
      </fieldset>
      {kind !== "none" ? (
        <>
          {address(
            "team",
            "Team channel webhook address (optional)",
            "team channel",
            kind === "slack"
              ? "In Slack, add an incoming webhook to the channel your teams read, then paste its address. Used for survey reminders a practitioner turns on."
              : "In Teams, add the workflow \"Post to a channel when a webhook request is received\" to the channel your teams read, then paste its address. Used for survey reminders a practitioner turns on.",
            view.kind === kind ? view.team : null,
          )}
          {address(
            "practitioners",
            "Practitioners' channel webhook address (optional)",
            "practitioners' channel",
            "For your own notices: a survey closed, results are ready, check-ins are due.",
            view.kind === kind ? view.practitioners : null,
          )}
        </>
      ) : null}
      {/* aria-disabled, not disabled, so keyboard focus stays on the button while saving. */}
      <Button type="submit" aria-disabled={pending || undefined} onClick={(e) => pending && e.preventDefault()}>
        {pending ? "Saving…" : "Save Slack or Teams settings"}
      </Button>
      <p role="status" className={state.error ? "text-sm text-destructive" : "text-sm"} data-testid="channel-saved">
        {state.error ?? state.message ?? (state.fieldErrors ? "Not saved. Check the highlighted fields." : "")}
      </p>
    </form>
  );
}
