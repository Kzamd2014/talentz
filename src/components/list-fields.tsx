"use client";

import { useId } from "react";
import { selectClass } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/*
 * The fields of list-finder.tsx. Their ids are made in the browser, because pages already visited stay in the
 * document, hidden, and ids made on the server can repeat there.
 */

export function FindField({ label, hint, find }: { label: string; hint?: string; find: string }) {
  const id = useId();
  return (
    <div className="w-full max-w-sm space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <Input id={id} name="find" type="search" defaultValue={find} maxLength={100} autoComplete="off" aria-describedby={hint ? `${id}-hint` : undefined} />
    </div>
  );
}

export function TeamSelect({ teams, chosen }: { teams: { id: string; name: string }[]; chosen: string | null }) {
  const id = useId();
  return (
    <div className="w-64 max-w-full space-y-1.5">
      <Label htmlFor={id}>Team</Label>
      <select id={id} name="team" defaultValue={chosen ?? ""} className={selectClass}>
        <option value="">All teams</option>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </div>
  );
}
