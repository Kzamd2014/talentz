"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CONCERN_WORDS, DRAFT_LIMITS, type Rehearsal, SAMPLE_DRAFT } from "@/lib/rehearsal/concerns";
import { rehearseAction } from "./actions";

type Run = { draft: string; rehearsal: Rehearsal; linesBefore: number | null };

const lineCount = (n: number) => (n === 1 ? "1 line" : `${n} lines`);

export function RehearsalForm({ changeId, aiEnabled }: { changeId: string; aiEnabled: boolean }) {
  const [draft, setDraft] = useState("");
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  // The draft as it was before "Use this rewrite", so it can be put back.
  const [replaced, setReplaced] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const focusOn = useRef<"results" | "draft" | null>(null);
  useEffect(() => {
    if (!focusOn.current) return;
    (focusOn.current === "results" ? heading : box).current?.focus();
    focusOn.current = null;
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setStatus(aiEnabled ? "Rehearsing. This can take up to a minute." : "Rehearsing.");
    const sent = draft;
    start(async () => {
      const result = await rehearseAction(changeId, sent).catch(() => ({ error: "Something went wrong. Your draft is still here; try again.", rehearsal: undefined }));
      setStatus("");
      if (result.rehearsal) {
        const rehearsal = result.rehearsal;
        setRun((before) => ({ draft: sent, rehearsal, linesBefore: before ? before.rehearsal.lines.length : null }));
        focusOn.current = "results";
      } else {
        setError(result.error ?? "Something went wrong. Try again.");
        focusOn.current = "draft";
      }
    });
  };

  const replaceDraft = (next: string, message: string, keep: string | null) => {
    setReplaced(keep);
    setDraft(next);
    setError("");
    setStatus(message);
    focusOn.current = "draft";
  };

  return (
    <div className="space-y-10">
      <form onSubmit={submit} className="space-y-3">
        <Label htmlFor="rehearsal-draft">Your draft announcement</Label>
        <Textarea
          id="rehearsal-draft"
          ref={box}
          rows={12}
          value={draft}
          maxLength={DRAFT_LIMITS.max}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "rehearsal-error" : undefined}
          onChange={(e) => setDraft(e.target.value)}
        />
        {error ? (
          <p id="rehearsal-error" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Rehearsing…" : run ? "Rehearse again" : "Rehearse"}
          </Button>
          {!draft.trim() ? (
            <Button type="button" variant="outline" disabled={pending} onClick={() => replaceDraft(SAMPLE_DRAFT, "A made-up sample was added.", null)}>
              Try a made-up sample
            </Button>
          ) : null}
          {replaced !== null ? (
            <Button type="button" variant="outline" disabled={pending} onClick={() => replaceDraft(replaced, "Your earlier draft is back.", null)}>
              Go back to my earlier draft
            </Button>
          ) : null}
        </div>
        <p role="status" data-testid="rehearsal-status" className="text-sm text-muted-foreground">
          {status}
        </p>
      </form>

      {run ? (
        <section aria-labelledby="rehearsal-heading" className="space-y-8" data-testid="rehearsal-results">
          <div className="space-y-3">
            <h2 id="rehearsal-heading" ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">
              How it might land
            </h2>
            <p className="max-w-prose rounded-xl border bg-secondary p-4 text-sm" data-testid="rehearsal-label">
              <strong>{run.rehearsal.source === "ai" ? "AI guesses, not facts." : "Guesses from built-in rules, not AI and not facts."}</strong>{" "}
              {run.rehearsal.source === "ai"
                ? "Your AI provider wrote these about your draft. Talentz matched them to each group's lowest readiness areas."
                : "Talentz checked your draft for common gaps and phrases, and matched them to each group's lowest readiness areas."}{" "}
              Nobody said any of this. Use it to prepare, then listen to what people really say.
            </p>
            {run.rehearsal.notice ? <p className="text-sm">{run.rehearsal.notice}</p> : null}
            {run.draft !== draft ? (
              <p className="text-sm font-medium" data-testid="rehearsal-stale">
                You&rsquo;ve changed the draft since this rehearsal. Rehearse again to update it.
              </p>
            ) : null}
            <p className="text-sm text-muted-foreground" data-testid="rehearsal-basis">
              {run.rehearsal.round
                ? `Based on the ${run.rehearsal.round} readiness round.`
                : "No readiness round has 5 or more responses yet, so this covers what people usually ask."}
              {run.rehearsal.hiddenGroups ? " Groups with too few answers to show are left out." : ""}
            </p>
          </div>

          <section aria-labelledby="audience-heading" className="space-y-4">
            <h3 id="audience-heading" className="text-xl font-semibold">
              Likely reactions and questions
            </h3>
            <ul className="grid gap-4 lg:grid-cols-2">
              {run.rehearsal.audiences.map((a) => {
                const theirs = run.rehearsal.lines.flatMap((l, n) => (l.concerns.some((c) => a.concerns.includes(c)) ? [n + 1] : []));
                return (
                  <li key={a.title} className="space-y-4 rounded-xl border bg-card p-5 shadow-sm" data-testid="rehearsal-audience">
                    <div className="space-y-1">
                      <h4 className="text-lg font-semibold">{a.title}</h4>
                      {a.basis.map((b) => (
                        <p key={b} className="text-sm text-muted-foreground">
                          {b}
                        </p>
                      ))}
                    </div>
                    {a.concerns.map((c) => (
                      <div key={c} className="space-y-1.5">
                        <h5 className="text-sm font-medium">{CONCERN_WORDS[c]}</h5>
                        <p className="text-sm">{run.rehearsal.concerns[c].reaction}</p>
                        <p className="text-sm text-muted-foreground">They may ask:</p>
                        <ul className="list-disc space-y-1 pl-5 text-sm">
                          {run.rehearsal.concerns[c].questions.map((q) => (
                            <li key={q}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                    {theirs.length ? (
                      <p className="border-t pt-3 text-sm">
                        Could lose them: {theirs.length === 1 ? "line" : "lines"} {new Intl.ListFormat("en").format(theirs.map(String))} below.
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {run.rehearsal.oneToOne ? (
              <p className="max-w-prose text-sm text-muted-foreground" data-testid="rehearsal-one-to-one">
                One person or role on your{" "}
                <Link href={`/dashboard/changes/${changeId}/stakeholders`} className="underline underline-offset-4">
                  stakeholder map
                </Link>{" "}
                has high influence and low support. Talentz doesn&rsquo;t guess how one person will react. Talk with them before you send this.
              </p>
            ) : null}
          </section>

          <section aria-labelledby="lines-heading" className="space-y-4">
            <h3 id="lines-heading" className="text-xl font-semibold">
              Lines that could lose people
            </h3>
            <p className="text-sm text-muted-foreground" data-testid="rehearsal-line-count">
              {run.rehearsal.lines.length ? `${lineCount(run.rehearsal.lines.length)} to look at` : "No lines stood out"}
              {run.linesBefore !== null ? `. Last time: ${lineCount(run.linesBefore)}.` : "."}
            </p>
            {run.rehearsal.lines.length ? (
              <ol className="list-decimal space-y-4 pl-6">
                {run.rehearsal.lines.map((l) => (
                  <li key={l.quote} className="max-w-prose space-y-1 pl-1" data-testid="rehearsal-line">
                    <blockquote className="font-medium">&ldquo;{l.quote}&rdquo;</blockquote>
                    <p className="text-sm">{l.why}</p>
                    {l.suggestion ? (
                      <p className="text-sm">
                        <span className="font-medium">Try:</span> {l.suggestion}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : null}
          </section>

          <section aria-labelledby="rewrite-heading" className="space-y-3">
            <h3 id="rewrite-heading" className="text-xl font-semibold">
              Suggested rewrite
            </h3>
            <p className="max-w-prose text-sm text-muted-foreground">Fill in anything in [square brackets]. Check every fact before you send it.</p>
            <p className="max-w-prose whitespace-pre-line rounded-xl border bg-card p-5" data-testid="rehearsal-rewrite">
              {run.rehearsal.rewrite}
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={pending || draft === run.rehearsal.rewrite}
              onClick={() => replaceDraft(run.rehearsal.rewrite.slice(0, DRAFT_LIMITS.max), "The rewrite is now your draft. Edit it, then rehearse again.", draft)}
            >
              Use this rewrite as my draft
            </Button>
          </section>
        </section>
      ) : null}
    </div>
  );
}
