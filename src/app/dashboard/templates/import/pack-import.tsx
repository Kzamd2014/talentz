"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { TemplateContents, templateSummary } from "@/components/template-contents";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PACK_LIMITS } from "@/lib/packs/format";
import { importPackAction, type PackPreview, previewPackAction } from "../actions";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const FAILED = ["Something went wrong. Check your connection and try again."];

export function PackImport() {
  const [file, setFile] = useState<string | null>(null);
  const [preview, setPreview] = useState<Extract<PackPreview, { ok: true }> | null>(null);
  const [chosen, setChosen] = useState<number[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [added, setAdded] = useState<{ id: string; name: string }[] | null>(null);
  const [pending, start] = useTransition();
  const focusTarget = useRef<string | null>(null);
  // Which file was picked last: a slow answer about an earlier one is dropped.
  const latest = useRef(0);

  useEffect(() => {
    if (!focusTarget.current) return;
    document.getElementById(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [preview, added, errors]);

  function fail(problems: string[]) {
    focusTarget.current = "pack-status";
    setErrors(problems);
  }

  function chooseFile(picked: File | undefined) {
    const turn = ++latest.current;
    setPreview(null);
    setFile(null);
    setErrors([]);
    if (!picked) return;
    if (picked.size > PACK_LIMITS.bytes) return fail(["That file is too big. A template file can be up to 500 KB."]);
    start(async () => {
      try {
        const text = await picked.text();
        const result = await previewPackAction(text);
        if (turn !== latest.current) return;
        if (!result.ok) return fail(result.errors);
        focusTarget.current = "pack-preview-heading";
        setFile(text);
        // One you already have, question for question, starts unticked.
        setChosen(result.templates.flatMap((t, i) => (t.here === "same" ? [] : [i])));
        setPreview(result);
      } catch {
        if (turn === latest.current) fail(FAILED);
      }
    });
  }

  function add() {
    if (!file || pending) return;
    setErrors([]);
    start(async () => {
      try {
        const result = await importPackAction(file, chosen);
        if (!result.ok) return fail(result.errors);
        focusTarget.current = "pack-done";
        setAdded(result.added);
      } catch {
        fail(FAILED);
      }
    });
  }

  if (added) {
    return (
      <div className="space-y-3 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="pack-done" tabIndex={-1} className="text-xl font-semibold outline-none" data-testid="pack-done">
          {added.length === 1 ? "Template added" : `${added.length} templates added`}
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-sm wrap-anywhere">
          {added.map((t) => (
            <li key={t.id}>
              <Link href={`/dashboard/templates/${t.id}`} className={linkClass}>
                {t.name}
              </Link>
            </li>
          ))}
        </ul>
        <Link href="/dashboard/templates" className={`text-sm ${linkClass}`}>
          See all your templates
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="pack-file-heading" className="space-y-3 rounded-xl border bg-card p-6 shadow-sm">
        <h2 id="pack-file-heading" className="text-xl font-semibold">
          1. Choose the file
        </h2>
        <div className="space-y-1.5">
          <Label htmlFor="pack-file">Template file</Label>
          <input
            id="pack-file"
            type="file"
            accept=".json,application/json"
            className="block max-w-full text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring file:mr-3 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:py-1.5 file:text-sm"
            aria-describedby="pack-file-hint"
            // So picking the same file again, after a failed try, reads it again.
            onClick={(e) => {
              e.currentTarget.value = "";
            }}
            onChange={(e) => chooseFile(e.target.files?.[0])}
          />
          <p id="pack-file-hint" className="text-sm text-muted-foreground">
            A .json file downloaded from Talentz, with up to {PACK_LIMITS.templates} templates.{" "}
            <a href="/samples/template-pack-sample.json" download className={linkClass}>
              Download a sample file
            </a>
          </p>
        </div>
      </section>

      <div id="pack-status" role="status" tabIndex={-1} className="text-sm outline-none" data-testid="pack-status">
        {pending ? (file ? "Adding…" : "Reading the file…") : null}
        {!pending && errors.length ? (
          <ul className="space-y-1 text-destructive wrap-anywhere">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ) : null}
      </div>

      {preview ? (
        <section aria-labelledby="pack-preview-heading" className="space-y-5" data-testid="pack-preview">
          <h2 id="pack-preview-heading" tabIndex={-1} className="text-xl font-semibold outline-none">
            2. Read it through
          </h2>
          <ul className="space-y-5">
            {preview.templates.map(({ template: t, notes, here }, i) => (
              <li key={i} className="space-y-3 rounded-xl border bg-card p-6 shadow-sm">
                <div className="flex items-start gap-3">
                  <input
                    id={`pack-${i}`}
                    type="checkbox"
                    className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    checked={chosen.includes(i)}
                    onChange={(e) => setChosen((c) => (e.target.checked ? [...c, i] : c.filter((x) => x !== i)))}
                    aria-describedby={`pack-${i}-summary${here || notes.length ? ` pack-${i}-notes` : ""}`}
                  />
                  <div className="min-w-0 space-y-1">
                    <h3>
                      <Label htmlFor={`pack-${i}`} className="text-base font-semibold wrap-anywhere">
                        {t.name}
                      </Label>
                    </h3>
                    <p id={`pack-${i}-summary`} className="text-sm">
                      {templateSummary(t)}
                    </p>
                    {t.description ? <p className="text-sm text-muted-foreground wrap-anywhere">{t.description}</p> : null}
                    {t.license ? <p className="text-xs text-muted-foreground wrap-anywhere">The file says: {t.license}</p> : null}
                  </div>
                </div>
                {here || notes.length ? (
                  <ul id={`pack-${i}-notes`} className="list-disc space-y-1 pl-5 text-sm" data-testid="pack-notes">
                    {here ? (
                      <li>
                        {here === "same"
                          ? "You already have this template, so it isn't ticked."
                          : "You already have a different template with this name. Adding this one keeps both."}
                      </li>
                    ) : null}
                    {notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                ) : null}
                <details open={preview.templates.length === 1}>
                  <summary className="cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring text-sm font-medium">
                    Every question<span className="sr-only"> in {t.name}</span>
                  </summary>
                  <div className="mt-3">
                    <TemplateContents template={t} level={4} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
          <Button type="button" onClick={add} aria-disabled={pending || undefined}>
            Add {chosen.length === 1 ? "1 template" : `${chosen.length} templates`}
          </Button>
        </section>
      ) : null}
    </div>
  );
}
