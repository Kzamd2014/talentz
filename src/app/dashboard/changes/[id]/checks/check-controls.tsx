"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type Area, UNSURE } from "@/lib/checks/questions";
import type { Gap } from "@/lib/checks/result";
import { orOffline } from "@/lib/or-offline";
import { type AddGapsState, addGapsAction, type CheckFormState, saveCheckAction } from "./actions";

const OFFLINE = "That couldn't be saved. Check your connection and try again.";
const VALUES = ["0", "1", "2", "unsure"] as const;

/** One question after another, each with four choices. `facts` are shown above an area's questions. */
export function CheckForm({
  changeId,
  kind,
  areas,
  values,
  facts = {},
}: {
  changeId: string;
  kind: string;
  areas: readonly Area[];
  values: Record<string, string>;
  facts?: Record<string, string>;
}) {
  const [state, action, pending] = useActionState<CheckFormState, FormData>(
    async (prev, form) =>
      orOffline(saveCheckAction(changeId, kind, prev, form), { error: OFFLINE, values: Object.fromEntries([...form].map(([k, v]) => [k, String(v)])), tries: (prev.tries ?? 0) + 1 }),
    {},
  );
  const chosen = state.values ?? values;
  const missing = state.missing ?? [];
  const status = useRef<HTMLParagraphElement>(null);

  // After a refused save, go to the first question with no answer.
  useEffect(() => {
    if (state.missing?.length) document.getElementById(`${state.missing[0]}-0`)?.focus();
    else if (state.error) status.current?.focus();
  }, [state]);

  return (
    <div className="space-y-3">
      <form action={action} noValidate key={state.tries ?? 0} className="space-y-8">
        {areas.map((area) => (
          <section key={area.key} aria-labelledby={`area-${area.key}`} className="space-y-6 rounded-xl border bg-card p-5 shadow-sm sm:p-6">
            <div className="space-y-2">
              <h2 id={`area-${area.key}`} className="text-xl font-semibold">
                {area.label}
              </h2>
              {facts[area.key] ? (
                <p id={`fact-${area.key}`} className="max-w-2xl text-sm text-muted-foreground" data-testid={`fact-${area.key}`}>
                  {facts[area.key]}
                </p>
              ) : null}
            </div>
            {area.questions.map((q, place) => {
              const unanswered = missing.includes(q.key);
              return (
                <fieldset
                  key={q.key}
                  role="radiogroup"
                  aria-labelledby={`${q.key}-question`}
                  aria-required="true"
                  aria-invalid={unanswered || undefined}
                  aria-describedby={[unanswered ? `${q.key}-error` : "", place === 0 && facts[area.key] ? `fact-${area.key}` : ""].filter(Boolean).join(" ") || undefined}
                  className="space-y-2"
                >
                  <legend id={`${q.key}-question`} className="max-w-2xl text-sm font-medium">
                    {q.question}
                  </legend>
                  {unanswered ? (
                    <p id={`${q.key}-error`} className="text-sm text-destructive">
                      Choose an answer. &ldquo;{UNSURE}&rdquo; is fine.
                    </p>
                  ) : null}
                  <div className="flex flex-col gap-x-6 gap-y-1 sm:flex-row sm:flex-wrap">
                    {VALUES.map((value, n) => (
                      <label key={value} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm">
                        <input id={`${q.key}-${value}`} type="radio" name={q.key} value={value} defaultChecked={chosen[q.key] === value} className="size-4 shrink-0 accent-primary" />
                        {q.options[n] ?? UNSURE}
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </section>
        ))}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "See the result"}
        </Button>
      </form>
      {/* Outside the form, which is rebuilt after a refused save, so screen readers notice the new words. */}
      <p ref={status} tabIndex={-1} role="status" className="text-sm text-destructive outline-none" data-testid="check-status">
        {state.error ?? (missing.length ? `${missing.length} ${missing.length === 1 ? "question still needs" : "questions still need"} an answer.` : "")}
      </p>
    </div>
  );
}

/** Gaps that aren't in the change plan yet. The clear ones start ticked. */
export function GapForm({ changeId, gaps, about }: { changeId: string; gaps: Gap[]; about: Record<Gap["kind"], string> }) {
  const [state, action, pending] = useActionState<AddGapsState, FormData>(async (prev, form) => orOffline(addGapsAction(changeId, prev, form), { error: OFFLINE }), {});
  // Only what someone changed, so a refused or finished add never ticks a box again.
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const status = useRef<HTMLParagraphElement>(null);
  // The boxes may be gone after this, so the keyboard goes to the message.
  useEffect(() => {
    if (state.message || state.error) status.current?.focus();
  }, [state]);
  return (
    <div className="space-y-4">
      {gaps.length ? (
        <form
          // Not `action={action}`: React resets such a form when it finishes, which would tick the first boxes again.
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            startTransition(() => action(form));
          }}
          className="space-y-4"
        >
          <fieldset className="space-y-3">
            <legend className="mb-3 text-sm">Choose the actions to add to the change plan. Clear gaps are already ticked.</legend>
            {gaps.map((g) => (
              <label key={g.id} className="flex cursor-pointer gap-3 rounded-lg border bg-card p-4 text-sm shadow-sm" data-testid="gap">
                <input type="checkbox" name="gap" value={g.id} checked={ticks[g.id] ?? g.weight === 2} onChange={(e) => setTicks({ ...ticks, [g.id]: e.target.checked })} aria-describedby={`${g.id}-why`} aria-labelledby={`${g.id}-title`} className="mt-0.5 size-4 shrink-0 accent-primary" />
                <span className="min-w-0 space-y-1">
                  <span id={`${g.id}-title`} className="block font-medium">
                    {g.action.title}
                  </span>
                  <span id={`${g.id}-why`} className="block text-muted-foreground">
                    {about[g.kind]}. {g.label}: {g.answer}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <Button type="submit" disabled={pending}>
            {pending ? "Adding…" : "Add to the change plan"}
          </Button>
        </form>
      ) : null}
      <p ref={status} tabIndex={-1} role="status" className="text-sm outline-none" data-testid="gap-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </div>
  );
}
