"use client";

import { useWarnUnsaved } from "@/lib/use-warn-unsaved";
import { useEffect, useRef, useState, useTransition } from "react";
import { FieldError, Status } from "@/components/form-field";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { type LanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { TRANSLATION_LIMITS, type TranslationRow } from "@/lib/i18n/translation";
import { OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { cn } from "@/lib/utils";
import { draftTranslationAction, removeLanguageAction, saveTranslationAction, type TranslationSaveState } from "../actions";

const KINDS = { title: "Survey name", section: "Section", statement: "Statement", question: "Question", choice: "Choice" } as const;

const wrapClass = "h-auto min-h-9 max-w-full shrink whitespace-normal aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

const WRITING = "Saving what you typed, then writing the empty lines. This can take a minute.";
const NOT_CHECKED = "Tick the box to say that someone fluent has checked the lines written by AI.";

const fieldId = (n: number) => `translation-${n}`;

/** Every line of the survey with its translation beside it. */
export function TranslationEditor({
  assessmentId,
  language,
  from,
  rows,
  ready,
  locked,
  aiOn,
  opened,
}: {
  assessmentId: string;
  language: LanguageCode;
  /** The language the questions are written in. */
  from: LanguageCode;
  rows: TranslationRow[];
  ready: boolean;
  /** Read only: people can already answer in it, or the survey has closed. */
  locked: boolean;
  /** The organization has an AI provider set up. */
  aiOn: boolean;
  /** The survey is open: marking as reviewed puts the words in front of people for good. */
  opened: boolean;
}) {
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.key, r.translation])));
  // Saving refreshes the rows, so they always hold what is saved.
  useWarnUnsaved(!locked && rows.some((r) => (texts[r.key] ?? "").trim() !== r.translation.trim()));
  const [state, setState] = useState<TranslationSaveState>({});
  const [confirming, setConfirming] = useState(false);
  const [fluent, setFluent] = useState(false);
  const [doing, setDoing] = useState("");
  const [pending, start] = useTransition();
  const mounted = useMounted();
  const keepRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  // Keep the keyboard in place as the remove question comes and goes.
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
    else if (asked.current) removeRef.current?.focus();
    asked.current = confirming;
  }, [confirming]);

  // The boxes and buttons go once people can answer in it: move to what the save said.
  const wasLocked = useRef(locked);
  useEffect(() => {
    if (locked && !wasLocked.current) document.getElementById("translation-status")?.focus();
    wasLocked.current = locked;
  }, [locked]);

  // After a save that needs fixes, go to the first line to fix. Effects run
  // again when a cached page is shown again, so once per result.
  const handled = useRef<object | null>(null);
  const drafting = useRef(false);
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    const first = rows.findIndex((r) => state.errors?.[r.key]);
    if (first >= 0) document.getElementById(fieldId(first))?.focus();
    else if (drafting.current) {
      // The draft button goes when nothing is left to write. Leave anyone who is typing where they are.
      const at = document.activeElement;
      if (!at || at === document.body || at.id === "draft-button") document.getElementById("translation-status")?.focus();
    }
    drafting.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const save = (reviewed: boolean) => {
    if (pending) return;
    // The AI's words need someone to say they have been read.
    if (reviewed && aiLines && !fluent) {
      setState({ error: NOT_CHECKED });
      document.getElementById("fluent-check")?.focus();
      return;
    }
    setDoing("Saving…");
    start(async () => setState(await orOffline(saveTranslationAction(assessmentId, language, texts, reviewed), { error: OFFLINE_KEPT })));
  };
  const draft = () => {
    if (pending) return;
    drafting.current = true;
    setDoing(WRITING);
    start(async () => {
      const result = await orOffline(draftTranslationAction(assessmentId, language, texts), { error: OFFLINE_KEPT });
      // Boxes stay open for typing meanwhile: only fill ones nobody has touched since.
      const written = result.rows;
      if (written) setTexts((now) => ({ ...now, ...Object.fromEntries(written.filter((r) => (now[r.key] ?? "") === (texts[r.key] ?? "")).map((r) => [r.key, r.translation])) }));
      setFluent(false);
      setState(result);
    });
  };
  const aiLines = rows.filter((r) => r.ai && (texts[r.key] ?? "") === r.translation).length;
  const remove = () => {
    if (pending) return;
    setDoing("Removing…");
    start(async () => setState(await orOffline(removeLanguageAction(assessmentId, language), { error: OFFLINE_KEPT })));
  };
  const target = LANGUAGES[language];

  const status = <Status id="translation-status" error={pending ? undefined : state.error} message={pending ? doing : state.message} />;

  if (locked) {
    return (
      <div className="space-y-4">
        {status}
        <dl className="divide-y rounded-xl border bg-card shadow-sm">
          {rows.map((r) => (
            <div key={r.key} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-2 sm:gap-6">
              <dt className="text-muted-foreground" lang={from} dir={LANGUAGES[from].dir}>
                {r.text}
              </dt>
              <dd lang={language} dir={target.dir}>
                {r.translation}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      {aiOn && rows.some((r) => r.changed || !(texts[r.key] ?? "").trim()) ? (
        <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <p id="draft-hint" className="max-w-2xl text-sm">
            Your AI provider can write a first draft of the empty lines{rows.some((r) => r.changed) ? " and the ones whose original has changed" : ""}. It is sent the questions, never any
            answers. People can&apos;t choose this language until someone fluent has checked the draft.
          </p>
          <Button id="draft-button" type="button" variant="outline" className={wrapClass} aria-describedby="draft-hint" disabled={!mounted} aria-disabled={pending || undefined} onClick={draft}>
            {pending && doing === WRITING ? "Writing. This can take a minute…" : "Draft the empty lines with AI"}
          </Button>
        </div>
      ) : null}
      <ul className="space-y-3">
        {rows.map((r, n) => {
          const error = state.errors?.[r.key];
          const id = fieldId(n);
          const text = texts[r.key] ?? "";
          // A choice says which question it belongs to.
          const question = r.kind === "choice" ? rows.find((q) => q.key === `i:${r.key.split(":")[1]}`)?.text : undefined;
          const notes = [
            r.ai && text === r.translation ? "Drafted by AI, not checked by a person yet." : null,
            r.changed ? "The original has changed since this was translated." : null,
          ].filter(Boolean);
          return (
            <li key={r.key} className="grid gap-2 rounded-xl border bg-card p-4 shadow-sm sm:grid-cols-2 sm:gap-6">
              <div className="space-y-1">
                <p id={`${id}-kind`} className="text-xs text-muted-foreground">
                  {KINDS[r.kind]}
                  {question ? (
                    <>
                      {" for: "}
                      <span lang={from} dir={LANGUAGES[from].dir}>
                        {question}
                      </span>
                    </>
                  ) : null}
                </p>
                <p id={`${id}-source`} lang={from} dir={LANGUAGES[from].dir} className="text-sm font-medium">
                  {r.text}
                </p>
              </div>
              <div className="space-y-1">
                <label id={`${id}-label`} htmlFor={id} className="text-xs text-muted-foreground">
                  In {target.english}
                </label>
                <Textarea
                  id={id}
                  rows={r.kind === "statement" || r.kind === "question" ? 2 : 1}
                  lang={language}
                  dir={target.dir}
                  className="min-h-0"
                  maxLength={TRANSLATION_LIMITS[r.kind]}
                  value={text}
                  disabled={!mounted}
                  onChange={(e) => setTexts({ ...texts, [r.key]: e.target.value })}
                  aria-invalid={error ? true : undefined}
                  aria-labelledby={`${id}-label ${id}-source${question ? ` ${id}-kind` : ""}`}
                  aria-describedby={[notes.length ? `${id}-notes` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined}
                />
                {notes.length ? (
                  <p id={`${id}-notes`} className="text-xs text-muted-foreground">
                    {notes.join(" ")}
                  </p>
                ) : null}
                <FieldError id={id} error={error} />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
        <p className="max-w-2xl text-sm">
          Have someone fluent in {target.english} read every line beside the original before you mark it as reviewed. A
          small change in meaning changes what the scores mean.
          {opened ? " The survey is open, so once it is reviewed people can answer in it and its words can't change." : ""}
        </p>
        {aiLines ? (
          <label className="flex max-w-2xl items-start gap-2 text-sm">
            <input id="fluent-check" type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" checked={fluent} disabled={!mounted}
              aria-invalid={state.error === NOT_CHECKED ? true : undefined}
              aria-describedby={state.error === NOT_CHECKED ? "translation-status" : undefined}
              onChange={(e) => {
                setFluent(e.target.checked);
                if (state.error === NOT_CHECKED) setState({});
              }}
            />
            Someone fluent in {target.english} has checked {aiLines === 1 ? "the line" : `the ${aiLines} lines`} written by AI.
          </label>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button type="button" className={wrapClass} disabled={!mounted} aria-disabled={pending || undefined} onClick={() => save(true)}>
            Save and mark as reviewed
          </Button>
          <Button type="submit" variant="outline" className={wrapClass} disabled={!mounted} aria-disabled={pending || undefined}>
            {ready ? "Save as a draft and stop offering it" : "Save as a draft"}
          </Button>
          <Button ref={removeRef} type="button" variant="ghost" className={wrapClass} disabled={!mounted} onClick={() => setConfirming(true)}>
            Remove {target.english}
          </Button>
        </div>
        {confirming ? (
          <div role="group" aria-label={`Remove ${target.english}`} className="space-y-3 rounded-lg border p-4 text-sm">
            <p id="remove-question">Remove {target.english} and everything translated on this page? This can&apos;t be undone.</p>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="destructive"
                aria-describedby="remove-question"
                className={cn(wrapClass, "focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring")}
                aria-disabled={pending || undefined}
                onClick={remove}
              >
                Yes, remove it
              </Button>
              <Button ref={keepRef} type="button" variant="outline" aria-describedby="remove-question" aria-disabled={pending || undefined} onClick={() => (pending ? undefined : setConfirming(false))}>
                Keep it
              </Button>
            </div>
          </div>
        ) : null}
        {status}
      </div>
    </form>
  );
}
