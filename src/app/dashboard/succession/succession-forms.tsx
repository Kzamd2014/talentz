"use client";

import { useActionState, useState } from "react";
import { described, FieldError, selectClass, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmButton } from "../plans/plan-forms";
import {
  addSuccessorAction,
  createRoleAction,
  deleteRoleAction,
  removeSuccessorAction,
  type RoleState,
  type SuccessorState,
  updateRoleAction,
  updateSuccessorAction,
} from "./actions";

type Option = { id: string; label: string };
const READINESS: { value: string; label: string }[] = [
  { value: "ready_now", label: "Ready now" },
  { value: "one_to_two_years", label: "Ready in 1-2 years" },
  { value: "three_plus_years", label: "Ready in 3+ years" },
];

/** Add or edit a key role. Controlled, so a refusal keeps what was typed. */
export function RoleForm({
  roleId,
  teams,
  people,
  values,
}: {
  roleId?: string;
  teams: Option[];
  people: Option[];
  values?: { title: string; teamId: string | null; holderId: string | null };
}) {
  const action = roleId ? updateRoleAction.bind(null, roleId) : createRoleAction;
  const [state, formAction, pending] = useActionState<RoleState, FormData>(action, {});
  const prefix = roleId ? "role-edit" : "role";
  useFormFocus(state, ["title", "team", "holder"], prefix);
  const [v, setV] = useState({ title: values?.title ?? "", team: values?.teamId ?? "", holder: values?.holderId ?? "" });
  const title = { id: `${prefix}-title`, error: state.fieldErrors?.title };
  const team = { id: `${prefix}-team`, error: state.fieldErrors?.team };
  const holder = { id: `${prefix}-holder`, error: state.fieldErrors?.holder, hint: "Optional. Leave empty if the role is open." };
  return (
    <form action={formAction} className="max-w-xl space-y-4" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-1.5">
        <Label htmlFor={title.id}>Role title</Label>
        <Input id={title.id} name="title" maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} aria-required="true" {...described(title)} />
        <FieldError {...title} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={team.id}>Team (optional)</Label>
        <select id={team.id} name="team" value={v.team} onChange={(e) => setV({ ...v, team: e.target.value })} className={selectClass} {...described(team)}>
          <option value="">No team</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <FieldError {...team} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={holder.id}>Current holder</Label>
        <select id={holder.id} name="holder" value={v.holder} onChange={(e) => setV({ ...v, holder: e.target.value })} className={selectClass} {...described(holder)}>
          <option value="">No one</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <p id={`${holder.id}-hint`} className="text-sm text-muted-foreground">
          {holder.hint}
        </p>
        <FieldError {...holder} />
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : roleId ? "Save the role" : "Add the role"}
      </Button>
      <p id={`${prefix}-status`} role="status" tabIndex={-1} className="text-sm focus-visible:outline-2 focus-visible:outline-ring" data-testid={`${prefix}-status`}>
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}

export function DeleteRole({ roleId, title }: { roleId: string; title: string }) {
  return (
    <ConfirmButton
      id="delete-role"
      question={`Delete ${title} and its successors? This can't be undone.`}
      label="Delete this role"
      confirmLabel="Delete it"
      pendingLabel="Deleting…"
      run={() => deleteRoleAction(roleId)}
    />
  );
}

export function AddSuccessorForm({ roleId, people }: { roleId: string; people: Option[] }) {
  const [state, formAction, pending] = useActionState<SuccessorState, FormData>(addSuccessorAction.bind(null, roleId), {});
  useFormFocus(state, ["person", "readiness", "note"], "successor");
  const [v, setV] = useState({ person: "", readiness: "", note: "" });
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.message) setV({ person: "", readiness: "", note: "" });
  }
  const person = { id: "successor-person", error: state.fieldErrors?.person };
  const readiness = { id: "successor-readiness", error: state.fieldErrors?.readiness };
  const note = { id: "successor-note", error: state.fieldErrors?.note, hint: "Optional, for practitioners only. Managers and the person don't see it." };
  return (
    <form action={formAction} className="max-w-xl space-y-4" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={person.id}>Person</Label>
          <select id={person.id} name="person" value={v.person} onChange={(e) => setV({ ...v, person: e.target.value })} className={selectClass} aria-required="true" {...described(person)}>
            <option value="">Choose someone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <FieldError {...person} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={readiness.id}>Readiness</Label>
          <select
            id={readiness.id}
            name="readiness"
            value={v.readiness}
            onChange={(e) => setV({ ...v, readiness: e.target.value })}
            className={selectClass}
            aria-required="true"
            {...described(readiness)}
          >
            <option value="">Choose</option>
            {READINESS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
          <FieldError {...readiness} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={note.id}>Note</Label>
        <Textarea id={note.id} name="note" rows={2} maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} {...described(note)} />
        <p id={`${note.id}-hint`} className="text-sm text-muted-foreground">
          {note.hint}
        </p>
        <FieldError {...note} />
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Adding…" : "Add successor"}
      </Button>
      <p id="successor-status" role="status" tabIndex={-1} className="text-sm focus-visible:outline-2 focus-visible:outline-ring" data-testid="successor-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}

export function SuccessorEditForm({
  roleId,
  successorId,
  person,
  values,
}: {
  roleId: string;
  successorId: string;
  person: string;
  values: { readiness: string; note: string };
}) {
  const [state, formAction, pending] = useActionState<SuccessorState, FormData>(updateSuccessorAction.bind(null, roleId, successorId), {});
  const [v, setV] = useState(values);
  const id = `succ-${successorId}`;
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end" aria-label={`Successor ${person}`} onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-1">
        <Label htmlFor={`${id}-readiness`}>
          Readiness<span className="sr-only"> for {person}</span>
        </Label>
        <select id={`${id}-readiness`} name="readiness" value={v.readiness} onChange={(e) => setV({ ...v, readiness: e.target.value })} className={selectClass}>
          {READINESS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-note`}>
          Note<span className="sr-only"> for {person}</span>
        </Label>
        <Input
          id={`${id}-note`}
          name="note"
          maxLength={500}
          value={v.note}
          onChange={(e) => setV({ ...v, note: e.target.value })}
          aria-invalid={state.fieldErrors?.note ? true : undefined}
          aria-describedby={`${id}-status`}
        />
      </div>
      <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
        Save<span className="sr-only"> {person}</span>
      </Button>
      <p id={`${id}-status`} role="status" className="text-sm sm:col-span-3" data-testid={`${id}-status`}>
        {state.error || state.fieldErrors?.note ? <span className="text-destructive">{state.error ?? state.fieldErrors?.note}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}

export function RemoveSuccessor({ successorId, person }: { successorId: string; person: string }) {
  return (
    <ConfirmButton
      id={`remove-${successorId}`}
      question={`Remove ${person} as a successor?`}
      label="Remove"
      labelContext={person}
      confirmLabel="Remove them"
      run={() => removeSuccessorAction(successorId)}
      doneFocusId="successors-heading"
      doneMessage={`${person} removed.`}
    />
  );
}
