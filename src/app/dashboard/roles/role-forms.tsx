"use client";

import { useWarnUnsaved } from "@/lib/use-warn-unsaved";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { described, FieldError, selectClass, Status, useFormFocus } from "@/components/form-field";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OFFLINE, OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { type CompetencyErrors, levelLabel, type ProfileErrors, type ProfileInput, ROLE_LEVELS, ROLE_LIMITS } from "@/lib/roles/profiles";
import { ConfirmButton } from "../plans/plan-forms";
import { addExampleRolesAction, addPathStepAction, deleteRoleProfileAction, removePathStepAction, saveRoleAction, type StepState } from "./actions";

type Row = { key: number; name: string; level: string; looksLike: string };
const outline = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The first field to fix, by id. */
function firstError(errors: ProfileErrors, rows: Row[]): string | null {
  if (errors.title) return "role-title";
  if (errors.family) return "role-family";
  if (errors.summary) return "role-summary";
  for (const [n, row] of rows.entries()) {
    const e = errors.competencies?.[n];
    if (e?.name) return `comp-name-${row.key}`;
    if (e?.level) return `comp-level-${row.key}`;
    if (e?.looksLike) return `comp-looks-${row.key}`;
  }
  return errors.list ? "add-competency" : null;
}

/**
 * Write or edit a whole role in one go. Nothing is saved until "Save", and a
 * refusal or a lost connection keeps everything typed.
 */
export function RoleEditor({
  profileId,
  version = 0,
  values,
  suggestions,
}: {
  profileId?: string;
  version?: number;
  values?: ProfileInput;
  suggestions: { competencies: string[]; families: string[] };
}) {
  const mounted = useMounted();
  const [title, setTitle] = useState(values?.title ?? "");
  const [family, setFamily] = useState(values?.family ?? "");
  const [summary, setSummary] = useState(values?.summary ?? "");
  const start = values?.competencies.length ? values.competencies : [{ name: "", level: 0, looksLike: "" }];
  const [rows, setRows] = useState<Row[]>(start.map((c, key) => ({ key, name: c.name, level: c.level ? String(c.level) : "", looksLike: c.looksLike })));
  const nextKey = useRef(start.length);
  const written = JSON.stringify([title, family, summary, rows.map((r) => [r.name, r.level, r.looksLike])]);
  const [opened] = useState(written);
  useWarnUnsaved(written !== opened);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [status, setStatus] = useState<{ error?: string; message?: string }>({});
  const [pending, startSaving] = useTransition();
  // Set by an event, used once the page has drawn the change.
  const focusId = useRef<string | null>(null);
  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  });

  const change = (key: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => {
    const key = nextKey.current++;
    focusId.current = `comp-name-${key}`;
    setRows((all) => [...all, { key, name: "", level: "", looksLike: "" }]);
    setErrors((e) => ({ ...e, list: undefined }));
  };
  const remove = (n: number) => {
    const gone = rows[n];
    const near = rows[n + 1] ?? rows[n - 1];
    focusId.current = near ? `comp-name-${near.key}` : "add-competency";
    setRows(rows.filter((r) => r.key !== gone.key));
    // Row errors go by position: drop this one's and move the later ones up.
    setErrors((e) => ({
      ...e,
      competencies: Object.fromEntries(Object.entries(e.competencies ?? {}).flatMap(([k, v]) => (Number(k) === n ? [] : [[Number(k) > n ? Number(k) - 1 : Number(k), v]]))),
    }));
    setStatus({ message: `Competency ${n + 1}${gone.name.trim() ? `, ${gone.name.trim()},` : ""} taken out. Save the role to keep this change.` });
  };
  const save = () => {
    if (pending) return;
    startSaving(async () => {
      const input = { title, family, summary, competencies: rows.map((r) => ({ name: r.name, level: Number(r.level), looksLike: r.looksLike })) };
      const result = await orOffline(saveRoleAction(profileId ?? null, input, version), { error: OFFLINE_KEPT });
      if (!result) return;
      const fixes = "errors" in result ? result.errors : undefined;
      setErrors(fixes ?? {});
      focusId.current = fixes ? firstError(fixes, rows) : "role-status";
      setStatus({ error: result.error ?? "Please fix the fields marked above." });
    });
  };

  const f = {
    title: { id: "role-title", error: errors.title },
    family: { id: "role-family", error: errors.family, hint: "yes" },
    summary: { id: "role-summary", error: errors.summary },
  };
  return (
    <form
      noValidate
      className="max-w-3xl space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={f.title.id}>Role title</Label>
            <Input id={f.title.id} disabled={!mounted} maxLength={ROLE_LIMITS.title} value={title} onChange={(e) => setTitle(e.target.value)} aria-required="true" {...described(f.title)} />
            <FieldError {...f.title} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={f.family.id}>Job family (optional)</Label>
            <Input id={f.family.id} disabled={!mounted} list="role-families" maxLength={ROLE_LIMITS.family} value={family} onChange={(e) => setFamily(e.target.value)} {...described(f.family)} />
            <p id={`${f.family.id}-hint`} className="text-sm text-muted-foreground">
              Groups similar roles together, for example &ldquo;Operations&rdquo;.
            </p>
            <FieldError {...f.family} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={f.summary.id}>What the role is for (optional)</Label>
          <Textarea id={f.summary.id} disabled={!mounted} rows={2} maxLength={ROLE_LIMITS.summary} value={summary} onChange={(e) => setSummary(e.target.value)} {...described(f.summary)} />
          <FieldError {...f.summary} />
        </div>
      </div>

      <section aria-labelledby="competencies-heading" className="space-y-4">
        <div className="space-y-2">
          <h2 id="competencies-heading" className="text-xl font-semibold">
            Competencies
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            What someone needs to be good at in this role, and how good. Use the same name for the same competency in every role, so roles can be
            compared: names you already use are offered as you type.
          </p>
          <LevelGuide />
        </div>
        <ol className="space-y-4">
          {rows.map((r, n) => (
            <CompetencyRow key={r.key} row={r} n={n} errors={errors.competencies?.[n] ?? {}} disabled={!mounted} onChange={(patch) => change(r.key, patch)} onRemove={() => remove(n)} />
          ))}
        </ol>
        {errors.list ? (
          <p id="role-list-error" className="text-sm text-destructive">
            {errors.list}
          </p>
        ) : null}
        <Button id="add-competency" type="button" variant="outline" disabled={rows.length >= ROLE_LIMITS.competencies} aria-describedby={errors.list ? "role-list-error" : undefined} onClick={add}>
          Add a competency
        </Button>
        {rows.length >= ROLE_LIMITS.competencies ? <p className="text-sm text-muted-foreground">That is the most a role can have.</p> : null}
      </section>

      <datalist id="role-families">
        {suggestions.families.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <datalist id="role-competencies">
        {suggestions.competencies.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      <div className="space-y-2">
        <Button type="submit" aria-disabled={pending || undefined}>
          {pending ? "Saving…" : profileId ? "Save the role" : "Add the role"}
        </Button>
        <Status id="role-status" error={pending ? undefined : status.error} message={pending ? undefined : status.message} />
      </div>
    </form>
  );
}

function CompetencyRow({
  row,
  n,
  errors,
  disabled,
  onChange,
  onRemove,
}: {
  row: Row;
  n: number;
  errors: CompetencyErrors;
  disabled: boolean;
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
}) {
  const name = { id: `comp-name-${row.key}`, error: errors.name };
  const level = { id: `comp-level-${row.key}`, error: errors.level };
  const looks = { id: `comp-looks-${row.key}`, error: errors.looksLike, hint: "yes" };
  const which = <span className="sr-only"> for competency {n + 1}</span>;
  return (
    <li className="space-y-3 rounded-xl border bg-card p-4 shadow-sm" data-testid="competency-row">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <div className="space-y-1.5">
          <Label htmlFor={name.id}>Name{which}</Label>
          <Input id={name.id} disabled={disabled} list="role-competencies" maxLength={ROLE_LIMITS.competency} value={row.name} onChange={(e) => onChange({ name: e.target.value })} aria-required="true" {...described(name)} />
          <FieldError {...name} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={level.id}>Level{which}</Label>
          <select id={level.id} disabled={disabled} value={row.level} onChange={(e) => onChange({ level: e.target.value })} className={selectClass} aria-required="true" {...described(level)}>
            <option value="">Choose a level</option>
            {ROLE_LEVELS.map((l) => (
              <option key={l.level} value={l.level}>
                {levelLabel(l.level)}
              </option>
            ))}
          </select>
          <FieldError {...level} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={looks.id}>What it looks like in this role (optional){which}</Label>
        <Textarea id={looks.id} disabled={disabled} rows={2} maxLength={ROLE_LIMITS.looksLike} value={row.looksLike} onChange={(e) => onChange({ looksLike: e.target.value })} {...described(looks)} />
        <p id={`${looks.id}-hint`} className="text-xs text-muted-foreground">
          About the job, never about someone in it. It is copied into development plans started from this role.
        </p>
        <FieldError {...looks} />
      </div>
      <Button type="button" size="sm" variant="outline" onClick={onRemove}>
        Take out<span className="sr-only"> competency {n + 1}{row.name.trim() ? `, ${row.name.trim()}` : ""}</span>
      </Button>
    </li>
  );
}

/** What the five levels mean. */
export function LevelGuide() {
  return (
    <details className="text-sm">
      <summary className={`w-fit cursor-pointer rounded-sm font-medium underline-offset-4 hover:underline ${outline}`}>What the levels mean</summary>
      <dl className="mt-2 space-y-1">
        {ROLE_LEVELS.map((l) => (
          <div key={l.level} className="flex flex-wrap gap-x-2">
            <dt className="font-medium">{levelLabel(l.level)}</dt>
            <dd className="text-muted-foreground">{l.meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export function AddStepForm({ fromId, roles }: { fromId: string; roles: { id: string; label: string }[] }) {
  const [state, formAction, pending] = useActionState<StepState, FormData>(addPathStepAction.bind(null, fromId), {});
  useFormFocus(state, ["to"], "step");
  // Adding the last one left takes the list away: stay on the message instead of losing the place.
  const none = roles.length === 0;
  const had = useRef(!none);
  useEffect(() => {
    if (none && had.current) document.getElementById("step-status")?.focus();
    had.current = !none;
  }, [none]);
  const [to, setTo] = useState("");
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.message) setTo("");
  }
  const field = { id: "step-to", error: state.fieldErrors?.to };
  return (
    <form action={formAction} className="max-w-xl space-y-3" noValidate onSubmit={(e) => pending && e.preventDefault()}>
      {none ? (
        <p className="text-sm text-muted-foreground">Every other role is already on the list.</p>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={field.id}>Add a role this one can lead to</Label>
          <div className="flex flex-wrap gap-2">
            <select id={field.id} name="to" value={to} onChange={(e) => setTo(e.target.value)} className={`${selectClass} max-w-sm`} {...described(field)}>
              <option value="">Choose a role</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline" aria-disabled={pending || undefined}>
              {pending ? "Adding…" : "Add"}
              <span className="sr-only"> this next role</span>
            </Button>
          </div>
          <FieldError {...field} />
        </div>
      )}
      <Status id="step-status" error={state.error} message={pending ? undefined : state.message} />
    </form>
  );
}

export function RemoveStep({ fromId, toId, title }: { fromId: string; toId: string; title: string }) {
  return (
    <ConfirmButton
      id={`remove-step-${toId}`}
      question={`Take ${title} off the list of next roles? The role itself stays.`}
      label="Remove"
      labelContext={`${title} from the next roles`}
      confirmLabel="Remove it"
      run={() => removePathStepAction(fromId, toId)}
      doneFocusId="next-heading"
      doneMessage={`${title} removed from the next roles.`}
    />
  );
}

export function DeleteRoleProfile({ profileId, title }: { profileId: string; title: string }) {
  return (
    <ConfirmButton
      id="delete-role-profile"
      question={`Delete ${title}? It also comes out of every career path. Development plans stay as they are. This can't be undone.`}
      label="Delete this role"
      confirmLabel="Delete it"
      pendingLabel="Deleting…"
      run={() => deleteRoleProfileAction(profileId)}
    />
  );
}

export function AddExamples({ count }: { count: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
       
        aria-disabled={pending || undefined}
        onClick={() => {
          if (pending) return;
          start(async () => {
            const result = await orOffline(addExampleRolesAction(), { error: OFFLINE });
            setError(result?.error);
            // Wait for the list to appear before moving focus to it.
            if (!result?.error) setTimeout(() => document.getElementById("families-heading")?.focus(), 100);
          });
        }}
      >
        {pending ? "Adding…" : `Add ${count} example roles`}
      </Button>
      <Status id="examples-status" error={error} />
    </div>
  );
}
