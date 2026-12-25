"use client";

import { useActionState, useState } from "react";
import { described, FieldError, selectClass, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { POOL_NAME_MAX, POOL_NOTE_MAX, POOL_PURPOSE_MAX, READY_AIM_MAX } from "@/lib/succession/pools";
import { READINESS, READINESS_LABELS } from "@/lib/succession/readiness";
import { ConfirmButton } from "../../plans/plan-forms";
import { addMemberAction, createPoolAction, deletePoolAction, type MemberState, type PoolState, removeMemberAction, updateMemberAction, updatePoolAction } from "./actions";

type Option = { id: string; label: string };
const readinessOptions = READINESS.map((r) => (
  <option key={r} value={r}>
    {READINESS_LABELS[r]}
  </option>
));

/** Add or edit a pool. Controlled, so a refusal keeps what was typed. */
export function PoolForm({ poolId, values }: { poolId?: string; values?: { name: string; purpose: string; readyAim: number } }) {
  const action = poolId ? updatePoolAction.bind(null, poolId) : createPoolAction;
  const [state, formAction, pending] = useActionState<PoolState, FormData>(action, {});
  const prefix = poolId ? "pool-edit" : "pool";
  useFormFocus(state, ["name", "purpose", "aim"], prefix);
  const [v, setV] = useState({ name: values?.name ?? "", purpose: values?.purpose ?? "", aim: String(values?.readyAim ?? 2) });
  const name = { id: `${prefix}-name`, error: state.fieldErrors?.name, hint: 'The type of role, for example "Future team leads".' };
  const purpose = { id: `${prefix}-purpose`, error: state.fieldErrors?.purpose };
  const aim = { id: `${prefix}-aim`, error: state.fieldErrors?.aim, hint: "A pool with fewer people ready now than this is marked thin." };
  return (
    <form action={formAction} className="max-w-xl space-y-4" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-1.5">
        <Label htmlFor={name.id}>Pool name</Label>
        <Input id={name.id} name="name" maxLength={POOL_NAME_MAX} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} aria-required="true" {...described(name)} />
        <p id={`${name.id}-hint`} className="text-sm text-muted-foreground">
          {name.hint}
        </p>
        <FieldError {...name} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={purpose.id}>What the role needs (optional)</Label>
        <Textarea id={purpose.id} name="purpose" rows={2} maxLength={POOL_PURPOSE_MAX} value={v.purpose} onChange={(e) => setV({ ...v, purpose: e.target.value })} {...described(purpose)} />
        <FieldError {...purpose} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={aim.id}>How many people you want ready now</Label>
        <Input
          id={aim.id}
          name="aim"
          type="number"
          min={1}
          max={READY_AIM_MAX}
          className="w-24"
          value={v.aim}
          onChange={(e) => setV({ ...v, aim: e.target.value })}
          aria-required="true"
          {...described(aim)}
        />
        <p id={`${aim.id}-hint`} className="text-sm text-muted-foreground">
          {aim.hint}
        </p>
        <FieldError {...aim} />
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : poolId ? "Save the pool" : "Add the pool"}
      </Button>
      <Status id={`${prefix}-status`} error={state.error} message={pending ? undefined : state.message} />
    </form>
  );
}

export function DeletePool({ poolId, name }: { poolId: string; name: string }) {
  return (
    <ConfirmButton
      id="delete-pool"
      question={`Delete ${name}? The people in it stay on your People list. This can't be undone.`}
      label="Delete this pool"
      confirmLabel="Delete it"
      pendingLabel="Deleting…"
      run={() => deletePoolAction(poolId)}
    />
  );
}

const EMPTY = { person: "", readiness: "", note: "" };

export function AddMemberForm({ poolId, people }: { poolId: string; people: Option[] }) {
  const [state, formAction, pending] = useActionState<MemberState, FormData>(addMemberAction.bind(null, poolId), {});
  useFormFocus(state, ["person", "readiness", "note"], "member");
  const [v, setV] = useState(EMPTY);
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.message) setV(EMPTY);
  }
  const person = { id: "member-person", error: state.fieldErrors?.person };
  const readiness = { id: "member-readiness", error: state.fieldErrors?.readiness };
  const note = { id: "member-note", error: state.fieldErrors?.note, hint: "Optional, for practitioners only. Leave out names. It is included if the person asks for their data." };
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
          <Label htmlFor={readiness.id}>Readiness for this type of role</Label>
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
            {readinessOptions}
          </select>
          <FieldError {...readiness} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={note.id}>Note</Label>
        <Textarea id={note.id} name="note" rows={2} maxLength={POOL_NOTE_MAX} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} {...described(note)} />
        <p id={`${note.id}-hint`} className="text-sm text-muted-foreground">
          {note.hint}
        </p>
        <FieldError {...note} />
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Adding…" : "Add to the pool"}
      </Button>
      <Status id="member-status" error={state.error} message={pending ? undefined : state.message} />
    </form>
  );
}

export function MemberEditForm({ poolId, memberId, person, values }: { poolId: string; memberId: string; person: string; values: { readiness: string; note: string } }) {
  const [state, formAction, pending] = useActionState<MemberState, FormData>(updateMemberAction.bind(null, poolId, memberId), {});
  const [v, setV] = useState(values);
  const id = `member-${memberId}`;
  const refused = state.error ?? state.fieldErrors?.readiness ?? state.fieldErrors?.note;
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end" aria-label={`Pool entry for ${person}`} onSubmit={(e) => pending && e.preventDefault()}>
      <div className="space-y-1">
        <Label htmlFor={`${id}-readiness`}>
          Readiness<span className="sr-only"> for {person}</span>
        </Label>
        <select id={`${id}-readiness`} name="readiness" value={v.readiness} onChange={(e) => setV({ ...v, readiness: e.target.value })} className={selectClass}
          aria-invalid={state.fieldErrors?.readiness ? true : undefined}
          aria-describedby={`${id}-status`}
        >
          {readinessOptions}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-note`}>
          Note<span className="sr-only"> for {person}</span>
        </Label>
        <Input
          id={`${id}-note`}
          name="note"
          maxLength={POOL_NOTE_MAX}
          value={v.note}
          onChange={(e) => setV({ ...v, note: e.target.value })}
          aria-invalid={state.fieldErrors?.note ? true : undefined}
          aria-describedby={`${id}-status`}
        />
      </div>
      <Button type="submit" variant="outline" className="justify-self-start" aria-disabled={pending || undefined}>
        Save<span className="sr-only"> {person}</span>
      </Button>
      <div className="sm:col-span-3">
        <Status id={`${id}-status`} error={refused} message={pending ? undefined : state.message} />
      </div>
    </form>
  );
}

export function RemoveMember({ memberId, person }: { memberId: string; person: string }) {
  return (
    <ConfirmButton
      id={`remove-${memberId}`}
      question={`Take ${person} out of this pool?`}
      label="Remove"
      labelContext={person}
      confirmLabel="Remove them"
      run={() => removeMemberAction(memberId)}
      doneFocusId="people-heading"
      doneMessage={`${person} removed.`}
    />
  );
}
