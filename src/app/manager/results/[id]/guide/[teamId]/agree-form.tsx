"use client";

import { type FormEvent, useActionState, useState } from "react";
import { ConfirmButton } from "@/app/dashboard/plans/plan-forms";
import { described, FieldError, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { removeTeamActionAction } from "../../../../actions";
import { type AgreeState, saveTeamActionAction } from "./actions";

/** Save the one action the team agreed. Controlled, so a refusal or a lost connection keeps what was typed. */
export function AgreeForm({ surveyId, teamId, maxLength, saved }: { surveyId: string; teamId: string; maxLength: number; saved: { id: string; title: string; dueOn: string | null } | null }) {
  const [state, formAction, pending] = useActionState<AgreeState, FormData>(
    (prev, form) => orOffline(saveTeamActionAction(surveyId, teamId, prev, form), { error: OFFLINE_KEPT }),
    {},
  );
  useFormFocus(state, ["title", "dueOn"], "agree");
  const [title, setTitle] = useState(saved?.title ?? "");
  const [dueOn, setDueOn] = useState(saved?.dueOn ?? "");
  // The message is about what was saved, so it goes as soon as something is typed.
  const [edited, setEdited] = useState(false);
  const [badDate, setBadDate] = useState(false);
  const [last, setLast] = useState({ state, savedId: saved?.id });
  if (last.state !== state || last.savedId !== saved?.id) {
    setLast({ state, savedId: saved?.id });
    if (last.state !== state) setEdited(false);
    if (last.savedId && !saved) {
      setTitle("");
      setDueOn("");
      setEdited(true);
    }
  }
  const check = (e: FormEvent<HTMLFormElement>) => {
    // A half-typed date reaches the server as an empty one, so it has to be caught here.
    const date = e.currentTarget.elements.namedItem("dueOn") as HTMLInputElement;
    setBadDate(date.validity.badInput);
    if (date.validity.badInput) date.focus();
    if (pending || date.validity.badInput) e.preventDefault();
  };
  const what = { id: "agree-title", error: state.fieldErrors?.title, hint: "yes" };
  const when = { id: "agree-dueOn", error: badDate ? "Finish the date, or clear it." : state.fieldErrors?.dueOn };
  return (
    <div className="space-y-4 border-t pt-4 print:hidden">
      <form action={formAction} className="space-y-4" noValidate onSubmit={check}>
        <div className="space-y-1.5">
          <Label htmlFor={what.id}>What we will do</Label>
          <Textarea
            id={what.id}
            name="title"
            rows={2}
            maxLength={maxLength}
            aria-required="true"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setEdited(true);
            }}
            {...described(what)}
          />
          <p id={`${what.id}-hint`} className="text-sm text-muted-foreground">
            The people who run surveys in your organization can read this, and so can anyone who manages this team now or later. Don&apos;t write scores, who said what
            or anyone&apos;s name.
          </p>
          <FieldError {...what} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={when.id}>When we will check back (optional)</Label>
          <Input
            id={when.id}
            name="dueOn"
            type="date"
            className="w-48"
            value={dueOn}
            onChange={(e) => {
              setDueOn(e.target.value);
              setEdited(true);
            }}
            {...described(when)}
          />
          <FieldError {...when} />
        </div>
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : saved ? "Save changes" : "Save this action"}
        </Button>
        <Status id="agree-status" error={pending || edited ? undefined : state.error} message={pending || edited ? "" : state.message} />
      </form>
      {saved ? (
        <ConfirmButton
          id="agree-remove"
          label="Remove this action"
          question="Remove this action? It goes from everyone's list, and its status is lost."
          confirmLabel="Remove it"
          run={() => orOffline(removeTeamActionAction(saved.id), { error: OFFLINE_KEPT })}
          doneFocusId="agree-title"
          doneMessage="Removed. It is no longer on anyone's list."
        />
      ) : null}
    </div>
  );
}
