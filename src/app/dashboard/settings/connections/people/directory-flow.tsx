"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { DirectoryChoices, DirectoryPreview } from "@/lib/data/directory-people";
import type { ImportSummary, LeaverReason } from "@/lib/data/people-import";
import type { Department } from "@/lib/directory/rows";
import { MAX_IMPORT_ROWS } from "@/lib/people/csv";
import { applyDirectoryAction, reviewDirectoryAction, type ReviewState } from "./actions";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const cardClass = "space-y-5 rounded-xl border bg-card p-6 shadow-sm";
const busyClass = "aria-disabled:cursor-not-allowed aria-disabled:opacity-50";
/** Past this many boxes, offer a way straight to Apply. */
const LONG = 20;
const NO_CHOICE = "Choose at least one department.";

const FIELD_WORDS = { name: "name", email: "email address", team: "team", jobTitle: "job title", level: "level", location: "location", fairness: "fairness fields" } as const;
const LEAVER_WORDS: Record<LeaverReason, string> = {
  gone: "no longer in the directory, or their account is turned off",
  moved: "now in a department you haven't chosen",
  unlinked: "added by hand or from a file, and not in the directory",
};
const count = (n: number) => n.toLocaleString("en");
const people = (n: number) => `${count(n)} ${n === 1 ? "person" : "people"}`;
const linkKey = (l: { team: string; manager: string }) => JSON.stringify([l.team, l.manager]);

type Ticks = Omit<DirectoryChoices, "fingerprint" | "managerLinks"> & { links: string[] };
/** Adding and updating start ticked. Anything that removes someone, gives access or may not be a person doesn't. */
const START: Ticks = { adds: true, changes: true, unclear: [], leavers: [], allLeavers: false, links: [] };

const toggle = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

function Tick({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex min-h-6 items-start gap-2 text-sm wrap-anywhere">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  );
}

export function DirectoryFlow() {
  const [departments, setDepartments] = useState<Department[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [review, setReview] = useState<Extract<ReviewState, { ok: true }> | null>(null);
  const [problem, setProblem] = useState<{ error: string; reconnect: boolean } | null>(null);
  const [ticks, setTicks] = useState<Ticks>(START);
  const [done, setDone] = useState<ImportSummary | null>(null);
  const [doing, setDoing] = useState("Reading your staff directory…");
  const [pending, start] = useTransition();
  const focusTarget = useRef<string | null>(null);
  const opened = useRef(false);

  useEffect(() => {
    if (!focusTarget.current) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [review, problem, done]);

  function show(result: ReviewState, focus: string | null) {
    setTicks(START);
    if (result.ok) {
      setDepartments(result.departments);
      setPicked(result.chosen ?? []);
      setReview(result);
    } else {
      if (result.departments) setDepartments(result.departments);
      setReview(null);
      setProblem({ error: result.error, reconnect: result.reconnect });
    }
    focusTarget.current = focus && (result.ok ? focus : "directory-problem");
  }

  function read(choice: string[] | undefined, focus: string | null) {
    setDoing("Reading your staff directory…");
    setProblem(null);
    setDone(null);
    // The button that was pressed may go away, so wait on the line that says what is happening.
    if (done || !departments) focusTarget.current = "directory-reading";
    start(async () => show(await reviewDirectoryAction(choice), focus));
  }

  useEffect(() => {
    // Once per visit, also when React runs effects twice in development.
    if (opened.current) return;
    opened.current = true;
    start(async () => show(await reviewDirectoryAction(), null));
  }, []);

  const saved = review?.chosen ?? null;
  const unsaved = saved !== null && (saved.length !== picked.length || saved.some((d) => !picked.includes(d)));
  const status = pending ? doing : review?.preview ? "Directory read. The preview is ready below." : review ? "Directory read. Choose departments below." : "";
  const total = (departments ?? []).reduce((n, d) => n + (picked.includes(d.name) ? d.people : 0), 0);
  const tooMany = total > MAX_IMPORT_ROWS;
  const preview = review?.preview ?? null;

  function pick(name: string) {
    // A read replaces the ticks with the saved ones.
    if (pending) return;
    setPicked((p) => toggle(p, name));
    setProblem((p) => (p?.error === NO_CHOICE ? null : p));
  }

  function choose() {
    if (pending || tooMany) return;
    if (!picked.length) {
      setProblem({ error: NO_CHOICE, reconnect: false });
      focusTarget.current = "directory-problem";
      return;
    }
    read(picked, "directory-preview-heading");
  }

  function apply() {
    if (pending || !preview || !review?.fingerprint) return;
    const { links, ...rest } = ticks;
    const choices = { ...rest, fingerprint: review.fingerprint, managerLinks: preview.managerLinks.filter((l) => links.includes(linkKey(l))) };
    setDoing("Applying the changes…");
    setProblem(null);
    start(async () => {
      const result = await applyDirectoryAction(choices);
      if (result.ok) {
        setDone(result.summary);
        setReview(null);
        focusTarget.current = "directory-done";
        return;
      }
      if (result.changed) show(await reviewDirectoryAction(), null);
      setProblem((later) => (result.changed && later ? later : { error: result.error, reconnect: result.reconnect }));
      focusTarget.current = "directory-problem";
    });
  }

  return (
    <div className="space-y-6">
      <p id="directory-reading" role="status" tabIndex={-1} className="text-sm outline-none" data-testid="directory-reading">
        {done ? "" : status}
      </p>
      {done ? <Done summary={done} again={() => read(undefined, "directory-preview-heading")} /> : null}
      {problem ? (
        <div id="directory-problem" tabIndex={-1} role="alert" className="max-w-2xl space-y-2 rounded-lg border border-destructive/40 bg-card px-4 py-3 text-sm outline-none">
          <p>{problem.error}</p>
          {problem.reconnect ? (
            <p>
              <Link href="/dashboard/settings/connections" className={linkClass}>
                Go to Connections to reconnect
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}
      {problem && !departments && !pending && !problem.reconnect ? (
        <Button type="button" variant="outline" onClick={() => read(undefined, "departments-heading")}>
          Try again
        </Button>
      ) : null}

      {departments && !done ? (
        <section aria-labelledby="departments-heading" className={cardClass}>
          <h2 id="departments-heading" tabIndex={-1} className="text-xl font-semibold outline-none">
            1. Choose departments
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Each department becomes a team. Talentz keeps nothing about people in departments you don&apos;t choose.
          </p>
          <fieldset className="space-y-3" aria-describedby={problem?.error === NO_CHOICE ? "directory-problem" : undefined}>
            <legend className="sr-only">Departments to bring in</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {departments.map((d) => (
                <Tick key={d.name} checked={picked.includes(d.name)} onChange={() => pick(d.name)}>
                  {d.name || "No department"} <span className="text-muted-foreground">({people(d.people)})</span>
                </Tick>
              ))}
            </div>
          </fieldset>
          <p className="text-sm" aria-live="polite" aria-atomic="true" id="department-total" data-testid="department-total">
            {people(total)} chosen.
            {tooMany ? ` Talentz can bring in up to ${count(MAX_IMPORT_ROWS)}, so choose fewer departments.` : ""}
          </p>
          {review ? <LeftOut {...review.leftOut} /> : null}
          {unsaved ? <p className="text-sm font-medium">You changed departments. Save them to update the preview.</p> : null}
          <Button type="button" variant="outline" className={`h-auto min-h-11 whitespace-normal ${busyClass}`} onClick={choose} aria-describedby="department-total" aria-disabled={pending || tooMany || undefined}>
            {pending ? "Working…" : "Save departments and see the preview"}
          </Button>
        </section>
      ) : null}

      {preview && !unsaved ? <Preview preview={preview} ticks={ticks} setTicks={setTicks} apply={apply} pending={pending} /> : null}
    </div>
  );
}

function LeftOut({ guests, turnedOff }: { guests: number; turnedOff: number }) {
  if (!guests && !turnedOff) return null;
  const parts = [guests ? `${count(guests)} guest ${guests === 1 ? "account" : "accounts"}` : "", turnedOff ? `${count(turnedOff)} ${turnedOff === 1 ? "account that is" : "accounts that are"} turned off` : ""].filter(Boolean);
  return (
    <p className="max-w-2xl text-sm text-muted-foreground">
      Left out of these numbers: {parts.join(" and ")}. Shared mailboxes and rooms are usually turned off too.
    </p>
  );
}

function Preview({ preview, ticks, setTicks, apply, pending }: { preview: DirectoryPreview; ticks: Ticks; setTicks: (next: (t: Ticks) => Ticks) => void; apply: () => void; pending: boolean }) {
  const { adds, changes, unclear, leavers, managerLinks, problems, pseudonymous, quietLocations } = preview;
  const { gone, moved, unlinked } = preview.leaverCounts;
  const missing = gone + moved + unlinked;
  const updates = changes.length > 0 || quietLocations;
  const removing = pseudonymous ? (ticks.allLeavers ? gone : 0) : ticks.leavers.length;
  const boxes = unclear.length + leavers.length + managerLinks.length;
  const nothing = !adds.length && !updates && !unclear.length && !missing && !managerLinks.length;
  return (
    <section aria-labelledby="directory-preview-heading" className={cardClass} data-testid="directory-preview">
      <h2 id="directory-preview-heading" tabIndex={-1} className="text-xl font-semibold outline-none">
        2. Check what will change
      </h2>
      <p className="text-sm" data-testid="directory-up-to-date">
        {nothing ? "Your people list matches the directory. " : ""}
        {people(preview.unchanged)} already up to date.
      </p>
      {boxes > LONG ? (
        <p className="text-sm">
          <a href="#directory-apply" className={linkClass}>
            Skip to Apply
          </a>
        </p>
      ) : null}
      {preview.goneDepartments.length ? (
        <p className="text-sm wrap-anywhere">
          No longer in the directory: {preview.goneDepartments.map((d) => d || "people with no department").join(", ")}. If a department was renamed, choose its new name above.
        </p>
      ) : null}
      {pseudonymous ? (
        <p className="max-w-2xl text-sm text-muted-foreground">
          Pseudonymous mode is on. Names below come from the directory. Talentz doesn&apos;t show which code belongs to whom, or whose
          office location is different.
        </p>
      ) : null}

      {adds.length ? (
        <div className="space-y-2">
          <Tick checked={ticks.adds} onChange={() => setTicks((t) => ({ ...t, adds: !t.adds }))}>
            Add {people(adds.length)}
          </Tick>
          <Names summary="People to add" items={adds.map((a) => ({ key: a.email, text: `${a.name}${a.teamName ? `, ${a.teamName}` : ""}` }))} />
        </div>
      ) : null}
      {updates ? (
        <div className="space-y-2">
          <Tick checked={ticks.changes} onChange={() => setTicks((t) => ({ ...t, changes: !t.changes }))}>
            {changes.length ? `Update ${people(changes.length)}${quietLocations ? ", and office locations" : ""}` : "Update office locations"}
          </Tick>
          {changes.length ? <Names summary="People to update" items={changes.map((c, i) => ({ key: String(i), text: `${c.label}${c.was ? ` (on your list as ${c.was})` : ""}: new ${c.fields.map((f) => FIELD_WORDS[f]).join(", ")}` }))} /> : null}
        </div>
      ) : null}
      {preview.newTeams.length ? <p className="text-sm wrap-anywhere">New teams: {preview.newTeams.join(", ")}</p> : null}

      {unclear.length ? (
        <Group title={`May not be a person (${count(unclear.length)})`} testId="directory-unclear" hint="The directory gives these no job title or manager, or doesn't say whether the account is on, so they may be shared mailboxes or rooms. Tick the ones to add.">
          {unclear.length > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTicks((t) => ({ ...t, unclear: t.unclear.length === unclear.length ? [] : unclear.map((u) => u.email) }))}
            >
              {ticks.unclear.length === unclear.length ? "Untick them all" : "Tick them all"}
            </Button>
          ) : null}
          <p className="text-sm" aria-live="polite" aria-atomic="true">
            {count(ticks.unclear.length)} of {count(unclear.length)} ticked
          </p>
          {unclear.map((u) => (
            <Tick key={u.email} checked={ticks.unclear.includes(u.email)} onChange={() => setTicks((t) => ({ ...t, unclear: toggle(t.unclear, u.email) }))}>
              {u.name}, {u.email}
              {u.teamName ? ` (${u.teamName})` : ""}
            </Tick>
          ))}
        </Group>
      ) : null}

      {managerLinks.length || preview.managerNotes.length ? (
        <Group
          title="Managers"
          testId="directory-managers"
          plain={!managerLinks.length}
          hint={managerLinks.length ? "Ticking a manager lets them see the whole team, including people they don't manage themselves. Tick only the ones who should." : undefined}
        >
          {managerLinks.map((l) => (
            <Tick key={linkKey(l)} checked={ticks.links.includes(linkKey(l))} onChange={() => setTicks((t) => ({ ...t, links: toggle(t.links, linkKey(l)) }))}>
              Let {l.manager} see everyone in the {l.team} team
            </Tick>
          ))}
          {preview.managerNotes.map((n) => (
            <p key={n} className="text-sm text-muted-foreground">
              {n}
            </p>
          ))}
        </Group>
      ) : null}

      {missing ? (
        <Group
          title={`May have left (${count(missing)})`}
          testId="directory-leavers"
          hint="Removing someone from the list also deletes their development plans, talent review placements and any 360 feedback about them. Anyone you don't tick stays as they are."
        >
          {pseudonymous ? (
            <>
              <p className="text-sm">Pseudonymous mode is on, so they are counted, not named.</p>
              {gone ? (
                <Tick checked={ticks.allLeavers} onChange={() => setTicks((t) => ({ ...t, allLeavers: !t.allLeavers }))}>
                  Remove the {people(gone)} who came from the directory and {gone === 1 ? "is" : "are"} no longer in it
                </Tick>
              ) : null}
              {moved + unlinked ? <p className="text-sm text-muted-foreground">{people(moved + unlinked)} not in the chosen departments will stay.</p> : null}
            </>
          ) : (
            leavers.map((l) => (
              <Tick key={l.id} checked={ticks.leavers.includes(l.id)} onChange={() => setTicks((t) => ({ ...t, leavers: toggle(t.leavers, l.id) }))}>
                Remove {l.label} <span className="text-muted-foreground">({LEAVER_WORDS[l.reason]})</span>
              </Tick>
            ))
          )}
        </Group>
      ) : null}

      {problems.length ? (
        <Group title={`Can't be brought in (${count(problems.length)})`} testId="directory-problems" plain>
          <ul className="list-disc space-y-1 pl-5 text-sm wrap-anywhere">
            {problems.map((p, i) => (
              <li key={i}>
                {p.who}: {p.reason}
              </li>
            ))}
          </ul>
        </Group>
      ) : null}

      {nothing ? null : (
        <p id="directory-unticked" className="max-w-2xl text-sm text-muted-foreground">What you leave unticked stays as it is, and the daily check won&apos;t count it again until something changes.</p>
      )}
      {nothing ? null : (
        <Button id="directory-apply" aria-describedby="directory-unticked" type="button" className={`min-h-11 ${busyClass}`} onClick={apply} aria-disabled={pending || undefined} data-testid="directory-apply">
          {pending ? "Working…" : removing ? `Apply and remove ${people(removing)}` : "Apply"}
        </Button>
      )}
    </section>
  );
}

/** A titled box: a form group when it holds tick boxes, a plain section when it doesn't. */
function Group({ title, hint, testId, plain, children }: { title: string; hint?: string; testId: string; plain?: boolean; children: ReactNode }) {
  if (plain) {
    return (
      <div className="space-y-2 rounded-lg border p-4" data-testid={testId}>
        <h3 className="text-sm font-semibold">{title}</h3>
        {children}
      </div>
    );
  }
  return (
    <fieldset className="space-y-2 rounded-lg border p-4" data-testid={testId}>
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      {hint ? <p className="max-w-2xl text-sm text-muted-foreground">{hint}</p> : null}
      {children}
    </fieldset>
  );
}

function Names({ summary, items }: { summary: string; items: { key: string; text: string }[] }) {
  return (
    <details className="pl-6">
      <summary className="cursor-pointer text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{summary}</summary>
      <ul className="mt-2 space-y-1 text-sm wrap-anywhere">
        {items.map((i) => (
          <li key={i.key}>{i.text}</li>
        ))}
      </ul>
    </details>
  );
}

function Done({ summary: s, again }: { summary: ImportSummary; again: () => void }) {
  return (
    <div className={cardClass} data-testid="directory-done">
      <h2 id="directory-done" tabIndex={-1} className="text-xl font-semibold outline-none">
        Changes applied
      </h2>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>{people(s.added)} added</li>
        <li>{people(s.updated)} updated</li>
        {s.removed ? <li>{people(s.removed)} removed</li> : null}
        {s.teamsCreated ? <li>{count(s.teamsCreated)} new {s.teamsCreated === 1 ? "team" : "teams"}</li> : null}
        {s.managersLinked ? <li>{count(s.managersLinked)} {s.managersLinked === 1 ? "manager" : "managers"} linked to a team</li> : null}
      </ul>
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/dashboard/people" className={`text-sm ${linkClass}`}>
          See the people list
        </Link>
        <Button type="button" variant="outline" onClick={again}>
          Check again
        </Button>
      </div>
    </div>
  );
}
