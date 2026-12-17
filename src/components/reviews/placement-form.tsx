"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { selectClass } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Level = "low" | "medium" | "high";
const LEVELS: { value: Level; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export type PlacementFormState = { error?: string; message?: string };

/**
 * One person's placement: performance, potential and a short note. Used by
 * practitioners (the agreed placement) and managers (their proposal).
 */
export function PlacementForm({
  id,
  person,
  action,
  values,
  submitLabel,
}: {
  /** Unique per row, for field ids. */
  id: string;
  person: string;
  action: (prev: PlacementFormState, form: FormData) => Promise<PlacementFormState>;
  values: { performance: Level | null; potential: Level | null; note: string };
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<PlacementFormState, FormData>(action, {});
  // Controlled, so a save keeps the row (and its status line) in place, and a
  // change from elsewhere, such as using a manager's proposal, shows here.
  const [form, setForm] = useState({ performance: values.performance ?? "", potential: values.potential ?? "", note: values.note });
  const saved = `${values.performance}|${values.potential}|${values.note}`;
  const lastSaved = useRef(saved);
  useEffect(() => {
    if (lastSaved.current === saved) return;
    lastSaved.current = saved;
    setForm({ performance: values.performance ?? "", potential: values.potential ?? "", note: values.note });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const handled = useRef<object | null>(null);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.error) statusRef.current?.focus();
  }, [state]);
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[8rem_8rem_1fr_auto] sm:items-end" aria-label={`Placement for ${person}`}>
      <div className="space-y-1">
        <Label htmlFor={`${id}-performance`}>Performance</Label>
        <select id={`${id}-performance`} name="performance" value={form.performance} onChange={(e) => setForm({ ...form, performance: e.target.value })} className={selectClass}>
          <option value="">Not placed</option>
          {LEVELS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-potential`}>Potential</Label>
        <select id={`${id}-potential`} name="potential" value={form.potential} onChange={(e) => setForm({ ...form, potential: e.target.value })} className={selectClass}>
          <option value="">Not placed</option>
          {LEVELS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-note`}>Note (optional)</Label>
        <Input id={`${id}-note`} name="note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={500} />
      </div>
      <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : submitLabel}
        <span className="sr-only"> for {person}</span>
      </Button>
      <p ref={statusRef} role="status" tabIndex={-1} className="text-sm outline-none sm:col-span-4" data-testid={`${id}-status`}>
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}
