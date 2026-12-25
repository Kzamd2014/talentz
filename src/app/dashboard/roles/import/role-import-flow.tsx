"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { OFFLINE, orOffline } from "@/lib/or-offline";
import { MAX_ROLE_FILE_SIZE, type RoleFileProblem } from "@/lib/roles/file";
import { importRolesAction, previewRolesAction, type RoleImportState } from "./actions";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const SHOWN = 50;
const roles = (n: number) => `${n} ${n === 1 ? "role" : "roles"}`;
const offline = { ok: false, error: OFFLINE } as const;

/** Choose a file, see what it would add, then add it. */
export function RoleImportFlow() {
  const mounted = useMounted();
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<RoleImportState | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const focusId = useRef<string | null>(null);
  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  }, [state, done]);

  const show = (next: RoleImportState, finished: boolean) => {
    focusId.current = next.ok ? (finished ? "roles-done" : "roles-preview") : "roles-import-status";
    setState(next);
    setDone(finished && next.ok);
  };
  const choose = (file: File | undefined) => {
    setState(null);
    setDone(false);
    setText(null);
    if (!file) return;
    start(async () => {
      // Checked before reading, so a huge file can't stall the page.
      if (file.size > MAX_ROLE_FILE_SIZE) return show({ ok: false, error: "That file is too big." }, false);
      const read = await file.text();
      setText(read);
      show(await orOffline(previewRolesAction(read), offline), false);
    });
  };
  const add = () => {
    if (text === null || pending) return;
    start(async () => show(await orOffline(importRolesAction(text), offline), true));
  };

  if (state?.ok && done) {
    return (
      <div className="space-y-3 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="roles-done" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring" data-testid="roles-done">
          {roles(state.result.add.length)} added
        </h2>
        <Link href="/dashboard/roles" className={linkClass}>
          See your roles
        </Link>
      </div>
    );
  }
  const error = state && !state.ok ? state.error : "";
  return (
    <div className="space-y-6">
      <section aria-labelledby="roles-file-heading" className="space-y-3 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="roles-file-heading" className="text-xl font-semibold">
          Choose the file
        </h2>
        <div className="space-y-1.5">
          <Label htmlFor="roles-file">CSV file</Label>
          <input
            id="roles-file"
            type="file"
            disabled={!mounted}
            accept=".csv,.tsv,.txt,text/csv"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "roles-import-status roles-file-hint" : "roles-file-hint"}
            // Emptied first, so choosing the same file again after fixing it counts as a change.
            onClick={(e) => {
              e.currentTarget.value = "";
            }}
            onChange={(e) => choose(e.target.files?.[0])}
            className="block w-full min-w-0 text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm"
          />
          <div id="roles-file-hint" className="space-y-1 text-sm text-muted-foreground">
            <p>One line for each competency of a role, with a header row. It needs columns called Role, Competency and Level (1 to 5).</p>
            <p>You can also have Job family, What the role is for, What it looks like, and Can lead to (role titles with a semicolon between them).</p>
          </div>
        </div>
        <p className="text-sm">
          <a href="/dashboard/roles/file?example" download className={linkClass}>
            Download an example file
          </a>{" "}
          to copy the layout.
        </p>
      </section>

      <p id="roles-import-status" role="status" tabIndex={-1} className="text-sm focus-visible:outline-2 focus-visible:outline-ring" data-testid="roles-import-status">
        {pending ? "Working on it…" : error ? <span className="text-destructive">{error}</span> : ""}
      </p>

      {state?.ok ? (
        <section aria-labelledby="roles-preview" className="space-y-4 rounded-xl border bg-card p-6 shadow-sm">
          <h2 id="roles-preview" tabIndex={-1} className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring">
            {state.result.add.length ? `${roles(state.result.add.length)} to add` : state.problems.length ? "No roles can be added yet: fix the file" : "Nothing new to add"}
          </h2>
          {state.result.add.length ? <Names names={state.result.add} testId="roles-to-add" /> : null}
          {state.result.existing.length ? (
            <div className="space-y-1 text-sm">
              <h3 className="font-medium">Already here, so left as they are</h3>
              <Names names={state.result.existing} testId="roles-existing" />
            </div>
          ) : null}
          {state.result.unknownNext.length ? (
            <div className="space-y-1 text-sm">
              <h3 className="font-medium">Next roles that don&apos;t exist, so no path is made to them</h3>
              <Names names={state.result.unknownNext} testId="roles-unknown" />
            </div>
          ) : null}
          {state.problems.length ? <Problems problems={state.problems} /> : null}
          {state.result.add.length ? (
            <Button type="button" aria-disabled={pending || undefined} onClick={add}>
              {pending ? "Adding…" : `Add ${roles(state.result.add.length)}`}
            </Button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function Names({ names, testId }: { names: string[]; testId: string }) {
  return (
    <p className="text-sm" data-testid={testId}>
      {names.slice(0, SHOWN).join(", ")}
      {names.length > SHOWN ? ` and ${names.length - SHOWN} more` : ""}
    </p>
  );
}

function Problems({ problems }: { problems: RoleFileProblem[] }) {
  return (
    <div className="space-y-1 text-sm">
      <h3 className="font-medium">To fix in the file</h3>
      <p className="text-muted-foreground">A role with a problem is left out whole. Fix the lines and choose the file again.</p>
      <ul className="list-disc space-y-1 pl-5" data-testid="roles-problems">
        {problems.slice(0, SHOWN).map((p) => (
          <li key={`${p.line}-${p.reason}`}>
            Line {p.line}
            {p.role ? `, ${p.role}` : ""}: {p.reason}
          </li>
        ))}
      </ul>
      {problems.length > SHOWN ? <p className="text-muted-foreground">{problems.length - SHOWN} more.</p> : null}
    </div>
  );
}
