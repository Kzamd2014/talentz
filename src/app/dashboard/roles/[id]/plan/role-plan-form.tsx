"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { described, FieldError, selectClass, Status } from "@/components/form-field";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PLAN_LIMITS } from "@/lib/dev-plans/validate";
import { OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { levelLabel, ROLE_LEVELS } from "@/lib/roles/profiles";
import { createRolePlanAction, type RolePlanErrors } from "./actions";

type Competency = { key: string; name: string; level: number; from: number | null; suggested: boolean; looksLike: string };

/** Pick a person and which competencies become goals. The levels to aim for come from the role, on the server. */
export function RolePlanForm({
  roleId,
  roleTitle,
  fromTitle,
  version,
  people,
  competencies,
}: {
  roleId: string;
  roleTitle: string;
  fromTitle: string | null;
  version: number;
  people: { id: string; label: string }[];
  competencies: Competency[];
}) {
  const mounted = useMounted();
  const [person, setPerson] = useState("");
  const [title, setTitle] = useState(() => `Towards ${roleTitle}`.slice(0, PLAN_LIMITS.title));
  const [reviewOn, setReviewOn] = useState("");
  const [picked, setPicked] = useState<Record<string, boolean>>(() => Object.fromEntries(competencies.map((c) => [c.key, c.suggested])));
  const [now, setNow] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<RolePlanErrors>({});
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const focusId = useRef<string | null>(null);
  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  });

  const idOf = (key: string) => `goal-${competencies.findIndex((c) => c.key === key)}`;
  const submit = () => {
    if (pending) return;
    start(async () => {
      const goals = competencies.filter((c) => picked[c.key]).map((c) => ({ key: c.key, currentLevel: Number(now[c.key] ?? "") }));
      const result = await orOffline(createRolePlanAction(roleId, { personId: person, title, reviewOn, goals }, version), { error: OFFLINE_KEPT });
      if (!result) return;
      const e = ("errors" in result ? result.errors : undefined) ?? {};
      setErrors(e);
      const firstLevel = competencies.find((c) => e.levels?.[c.key]);
      focusId.current = e.person
        ? "plan-person"
        : e.title
          ? "plan-title"
          : e.reviewOn
            ? "plan-reviewOn"
            : firstLevel
              ? `${idOf(firstLevel.key)}-now`
              : e.goals
                ? "goal-0"
                : "role-plan-status";
      setError(result.error ?? "Please fix the fields marked above.");
    });
  };

  const f = {
    person: { id: "plan-person", error: errors.person },
    title: { id: "plan-title", error: errors.title },
    reviewOn: { id: "plan-reviewOn", error: errors.reviewOn },
  };
  return (
    <form
      noValidate
      className="max-w-3xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={f.person.id}>Person</Label>
          <select id={f.person.id} disabled={!mounted} value={person} onChange={(e) => setPerson(e.target.value)} className={selectClass} aria-required="true" {...described(f.person)}>
            <option value="">Choose someone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
          <FieldError {...f.person} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={f.reviewOn.id}>Review date (optional)</Label>
          <Input id={f.reviewOn.id} type="date" disabled={!mounted} value={reviewOn} onChange={(e) => setReviewOn(e.target.value)} {...described(f.reviewOn)} />
          <FieldError {...f.reviewOn} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={f.title.id}>Plan title</Label>
        <Input id={f.title.id} disabled={!mounted} maxLength={PLAN_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} aria-required="true" {...described(f.title)} />
        <FieldError {...f.title} />
      </div>

      <fieldset className="space-y-3" aria-describedby={errors.goals ? "plan-goals-hint plan-goals-error" : "plan-goals-hint"}>
        <legend className="text-xl font-semibold">What to work on</legend>
        <p id="plan-goals-hint" className="text-sm text-muted-foreground">
          {fromTitle
            ? `Ticked for you: what ${roleTitle} asks for beyond ${fromTitle}. Change any of it to fit the person.`
            : `Everything ${roleTitle} asks for. Untick what they don't need to work on.`}
        </p>
        {errors.goals ? (
          <p id="plan-goals-error" className="text-sm text-destructive">
            {errors.goals}
          </p>
        ) : null}
        <ul className="space-y-3">
          {competencies.map((c, n) => {
            const id = `goal-${n}`;
            const level = { id: `${id}-now`, error: errors.levels?.[c.key] };
            return (
              <li key={c.key} className="space-y-3 rounded-xl border bg-card p-4 shadow-sm" data-testid="plan-goal">
                <div className="flex items-start gap-3">
                  <input
                    id={id}
                    type="checkbox"
                    disabled={!mounted}
                    checked={picked[c.key] ?? false}
                    onChange={(e) => setPicked({ ...picked, [c.key]: e.target.checked })}
                    aria-describedby={errors.goals && n === 0 ? `plan-goals-error ${id}-about` : `${id}-about`}
                    className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  />
                  <div className="space-y-1">
                    <label htmlFor={id} className="font-medium">
                      {c.name}
                    </label>
                    <p id={`${id}-about`} className="text-sm text-muted-foreground">
                      {roleTitle} asks for {levelLabel(c.level)}
                      {fromTitle ? (c.from ? `; ${fromTitle} asks for ${levelLabel(c.from)}` : `; ${fromTitle} doesn't ask for it`) : ""}.
                      {c.looksLike ? ` ${c.looksLike}` : ""}
                    </p>
                  </div>
                </div>
                {picked[c.key] ? (
                  <div className="space-y-1.5 pl-8">
                    <Label htmlFor={level.id}>
                      Where they are now<span className="sr-only"> in {c.name}</span>
                    </Label>
                    <select
                      id={level.id}
                      disabled={!mounted}
                      value={now[c.key] ?? ""}
                      onChange={(e) => setNow({ ...now, [c.key]: e.target.value })}
                      className={`${selectClass} max-w-xs`}
                      aria-required="true"
                      {...described(level)}
                    >
                      <option value="">Choose a level</option>
                      {ROLE_LEVELS.map((l) => (
                        <option key={l.level} value={l.level}>
                          {levelLabel(l.level)}
                        </option>
                      ))}
                    </select>
                    <FieldError {...level} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-muted-foreground">
          Each goal says what the role asks for, in the words above. The person reads it if you send them their plan, and so does their manager
          if the person shares it. Three or four goals at a time is usually plenty.
        </p>
      </fieldset>

      <div className="space-y-2">
        <Button type="submit" className="focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring" aria-disabled={pending || undefined}>
          {pending ? "Starting…" : "Start the plan"}
        </Button>
        <Status id="role-plan-status" error={pending ? undefined : error} />
      </div>
    </form>
  );
}
