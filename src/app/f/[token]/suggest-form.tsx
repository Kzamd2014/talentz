"use client";

import { useActionState } from "react";
import { described, FieldError, selectClass, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type SuggestState, suggestRaterAction } from "./actions";

export function SuggestRaterForm({ token, groups }: { token: string; groups: { value: string; label: string }[] }) {
  const [state, formAction, pending] = useActionState<SuggestState, FormData>(suggestRaterAction.bind(null, token), {});
  useFormFocus(state, ["email", "group"], "suggest");
  const email = { id: "suggest-email", error: state.fieldErrors?.email };
  const group = { id: "suggest-group", error: state.fieldErrors?.group };
  return (
    <form key={state.saved ?? 0} action={formAction} className="space-y-4 rounded-xl border bg-card p-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={email.id}>Their work email</Label>
          <Input id={email.id} name="email" type="email" autoComplete="off" {...described(email)} />
          <FieldError {...email} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={group.id}>How they work with you</Label>
          <select id={group.id} name="group" defaultValue="" className={selectClass} {...described(group)}>
            <option value="">Choose one</option>
            {groups.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label === "Manager" ? "My manager" : g.label === "Peers" ? "A peer" : g.label === "Direct reports" ? "Reports to me" : "Other"}
              </option>
            ))}
          </select>
          <FieldError {...group} />
        </div>
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Sending…" : "Suggest"}
      </Button>
      <Status id="suggest-status" error={state.error} message={state.message} />
    </form>
  );
}
