"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useMounted } from "@/components/report/use-mounted";
import { Label } from "@/components/ui/label";
import type { FairnessMatch } from "./actions";
import { type ColumnMap, IMPORT_FIELD_LABELS, IMPORT_FIELDS, type ImportField, MAX_IMPORT_BYTES } from "@/lib/people/csv";
import { applyImportAction, type ImportState, previewImportAction, type PreviewState } from "./actions";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring";
const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const SHOW = 50;

const FIELD_WORDS = { name: "name", email: "email address", team: "team", jobTitle: "job title", level: "level", location: "location", fairness: "fairness fields" } as const;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

type Preview = PreviewState & { header?: string[]; map?: ColumnMap };

export function ImportFlow({ owner }: { owner: boolean }) {
  const [csv, setCsv] = useState<string | null>(null);
  const [fileError, setFileError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [map, setMap] = useState<Partial<Record<ImportField | `fairness:${string}`, string>>>({});
  const [removeLeavers, setRemoveLeavers] = useState(false);
  const [fairness, setFairness] = useState<FairnessMatch[]>([]);
  const [done, setDone] = useState<ImportState | null>(null);
  const mounted = useMounted();
  const [pending, start] = useTransition();
  const focusTarget = useRef<string | null>(null);

  useEffect(() => {
    if (!focusTarget.current) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [preview, done]);

  function show(result: Preview) {
    setPreview(result);
    if (result.map) {
      setMap({
        ...Object.fromEntries(IMPORT_FIELDS.map((f) => [f, result.map![f] === null ? "" : String(result.map![f])])),
        ...Object.fromEntries((result.ok ? result.fairness : []).map((f) => [`fairness:${f.id}`, f.column === null ? "" : String(f.column)])),
      });
    }
    if (result.ok) setFairness(result.fairness);
    focusTarget.current = result.ok ? "import-preview-heading" : "import-status";
  }

  async function chooseFile(file: File | undefined) {
    setDone(null);
    setPreview(null);
    setRemoveLeavers(false);
    setFileError("");
    if (!file) return setCsv(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setCsv(null);
      setFileError("That file is too big. Import up to 20,000 people at a time.");
      return;
    }
    const text = await file.text();
    setCsv(text);
    start(async () => show(await previewImportAction({ csv: text }, null)));
  }

  function updatePreview() {
    if (!csv || pending) return;
    setDone(null);
    start(async () => show(await previewImportAction({ csv }, map)));
  }

  function apply() {
    if (!csv || pending) return;
    start(async () => {
      const result = await applyImportAction({ csv }, map, removeLeavers);
      focusTarget.current = "import-done";
      setDone(result);
      if (result.ok) setPreview(null);
    });
  }

  if (done?.ok) {
    const s = done.summary;
    return (
      <div className="space-y-3 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="import-done" tabIndex={-1} className="text-xl font-semibold outline-none" data-testid="import-done">
          Import finished
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>{plural(s.added, "person", "people")} added</li>
          <li>{plural(s.updated, "person", "people")} updated</li>
          {s.removed ? <li>{plural(s.removed, "person", "people")} removed</li> : null}
          {s.teamsCreated ? <li>{plural(s.teamsCreated, "new team", "new teams")}</li> : null}
          {s.managersLinked ? <li>{plural(s.managersLinked, "manager linked to a team", "managers linked to teams")}</li> : null}
          {s.leftAlone ? <li>{plural(s.leftAlone, "person was", "people were")} already on the list and left as they were</li> : null}
        </ul>
        <Link href="/dashboard/people" className={linkClass}>
          See the people list
        </Link>
      </div>
    );
  }

  const header = preview?.header;
  const plan = preview?.ok ? preview.plan : null;
  const error = fileError || (preview && !preview.ok ? preview.error : "") || (done && !done.ok ? done.error : "");

  return (
    <div className="space-y-6">
      <section aria-labelledby="import-file-heading" className="space-y-3 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="import-file-heading" className="text-xl font-semibold">
          1. Choose the file
        </h2>
        <div className="space-y-1.5">
          <Label htmlFor="import-file">CSV file</Label>
          <input
            id="import-file"
            type="file"
            // A file chosen before the page is ready would be ignored without a word.
            disabled={!mounted}
            accept=".csv,.tsv,.txt,text/csv"
            className="block w-full min-w-0 text-sm file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm"
            aria-describedby="import-file-hint"
            onChange={(e) => chooseFile(e.target.files?.[0])}
          />
          <p id="import-file-hint" className="text-sm text-muted-foreground">
            Comma, semicolon or tab separated, with a header row. Up to 20,000 people.
          </p>
        </div>
      </section>

      <p id="import-status" role="status" tabIndex={-1} className="text-sm outline-none" data-testid="import-status">
        {pending ? "Reading the file…" : error ? <span className="text-destructive">{error}</span> : ""}
      </p>

      {header ? (
        <section aria-labelledby="import-columns-heading" className="space-y-4 rounded-xl border bg-card p-6 shadow-sm">
          <h2 id="import-columns-heading" className="text-xl font-semibold">
            2. Match the columns
          </h2>
          <p className="text-sm text-muted-foreground">
            We guessed from the header row. Name and work email are needed; the rest are optional.
            {owner ? "" : " Only an owner can link managers to teams, so the manager's email is ignored for you."}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              ...IMPORT_FIELDS.map((field) => ({ key: field as ImportField | `fairness:${string}`, id: field as string, label: IMPORT_FIELD_LABELS[field] })),
              ...fairness.map((f) => ({ key: `fairness:${f.id}` as const, id: `fairness-${f.id}`, label: `${f.name} (fairness field)` })),
            ].map(({ key: field, id, label }) => (
              <div key={field} className="space-y-1.5">
                <Label htmlFor={`import-map-${id}`}>{label}</Label>
                <select
                  id={`import-map-${id}`}
                  className={selectClass}
                  value={map[field] ?? ""}
                  onChange={(e) => setMap((m) => ({ ...m, [field]: e.target.value }))}
                >
                  <option value="">Not in this file</option>
                  {header.map((h, i) => (
                    <option key={i} value={String(i)}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          {fairness.length ? (
            <p className="text-sm text-muted-foreground">
              Fairness field values must match the choices set in Settings (capitals don&apos;t matter). A line with any other value is left
              out and listed below. Blank cells keep what is there.
            </p>
          ) : null}
          <Button type="button" variant="outline" onClick={updatePreview} aria-disabled={pending || undefined}>
            Update the preview
          </Button>
        </section>
      ) : null}

      {plan && preview?.ok ? (
        <section aria-labelledby="import-preview-heading" className="space-y-5 rounded-xl border bg-card p-6 shadow-sm" data-testid="import-preview">
          <h2 id="import-preview-heading" tabIndex={-1} className="text-xl font-semibold outline-none">
            3. Check what will change
          </h2>
          <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="import-counts">
            <li>{plural(plan.adds.length, "person", "people")} to add</li>
            <li>{plural(plan.changes.length, "person", "people")} to update</li>
            <li>{plural(plan.unchanged, "person", "people")} already up to date</li>
            {plan.leftAlone ? (
              <li>
                {plural(plan.leftAlone, "person", "people")} already on the list will be left as they are: while pseudonymous
                mode is on, only an owner can update people.
              </li>
            ) : null}
            {plan.newTeams.length ? <li>New teams: {plan.newTeams.join(", ")}</li> : null}
            {preview.problems.length ? <li>{plural(preview.problems.length, "line", "lines")} with problems will be skipped</li> : null}
          </ul>

          {plan.adds.length ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium">People to add</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {plan.adds.slice(0, SHOW).map((a) => (
                  <li key={a.line}>
                    {a.name}
                    {a.teamName ? `, ${a.teamName}` : ""} <span className="text-muted-foreground">(line {a.line})</span>
                  </li>
                ))}
                {plan.adds.length > SHOW ? <li className="text-muted-foreground">and {plan.adds.length - SHOW} more</li> : null}
              </ul>
            </details>
          ) : null}

          {plan.changes.length ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium">People to update</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {plan.changes.slice(0, SHOW).map((c) => (
                  <li key={c.line}>
                    {c.label}: new {c.fields.map((f) => FIELD_WORDS[f]).join(", ")}{" "}
                    <span className="text-muted-foreground">(line {c.line})</span>
                  </li>
                ))}
                {plan.changes.length > SHOW ? <li className="text-muted-foreground">and {plan.changes.length - SHOW} more</li> : null}
              </ul>
            </details>
          ) : null}

          {plan.managerLinks.length || plan.managerNotes.length ? (
            <div className="space-y-2 text-sm" data-testid="import-managers">
              <h3 className="font-semibold">Managers</h3>
              {plan.managerLinks.length ? (
                <ul className="list-disc space-y-1 pl-5">
                  {plan.managerLinks.map((l) => (
                    <li key={`${l.team}:${l.manager}`}>
                      {l.manager} will see {l.team}
                    </li>
                  ))}
                </ul>
              ) : null}
              {plan.managerNotes.map((n) => (
                <p key={n} className="text-muted-foreground">
                  {n}
                </p>
              ))}
            </div>
          ) : null}

          {preview.problems.length ? (
            <div className="space-y-2 text-sm" data-testid="import-problems">
              <h3 className="font-semibold">Lines that will be skipped</h3>
              <ul className="list-disc space-y-1 pl-5">
                {preview.problems.slice(0, SHOW).map((p) => (
                  <li key={p.line}>
                    Line {p.line}: {p.reason}
                  </li>
                ))}
                {preview.problems.length > SHOW ? <li>and {preview.problems.length - SHOW} more</li> : null}
              </ul>
            </div>
          ) : null}

          {plan.leavers.length ? (
            <div className="space-y-2 rounded-lg border p-4 text-sm" data-testid="import-leavers">
              <h3 className="font-semibold">On the list but not in this file ({plan.leavers.length.toLocaleString("en")})</h3>
              <p className="text-muted-foreground">
                They may have left, or the file may cover only part of your organization. They stay unless you tick the box.
              </p>
              {plan.leavers[0]?.label ? (
                <details>
                  <summary className="cursor-pointer font-medium">Show who</summary>
                  <ul className="mt-2 space-y-1">
                    {plan.leavers.slice(0, SHOW).map((l, i) => (
                      <li key={i}>{l.label}</li>
                    ))}
                    {plan.leavers.length > SHOW ? <li className="text-muted-foreground">and {plan.leavers.length - SHOW} more</li> : null}
                  </ul>
                </details>
              ) : (
                <p className="text-muted-foreground">Pseudonymous mode is on, so they aren&apos;t listed.</p>
              )}
              {plan.canRemoveLeavers ? (
              <div className="flex items-start gap-2">
                <input
                  id="import-remove-leavers"
                  type="checkbox"
                  className="mt-1 size-4"
                  checked={removeLeavers}
                  onChange={(e) => setRemoveLeavers(e.target.checked)}
                  aria-describedby="import-remove-hint"
                />
                <div>
                  <Label htmlFor="import-remove-leavers">
                    Remove {plural(plan.leavers.length, "this person", "these people")} from the list
                  </Label>
                  <p id="import-remove-hint" className="text-muted-foreground">
                    Their development plans are deleted too. This can&apos;t be undone.
                  </p>
                </div>
              </div>
              ) : (
                <p>While pseudonymous mode is on, only an owner can remove people this way.</p>
              )}
            </div>
          ) : null}

          <Button type="button" onClick={apply} aria-disabled={pending || undefined} data-testid="import-apply">
            {pending ? "Importing…" : "Import"}
          </Button>
        </section>
      ) : null}
    </div>
  );
}
