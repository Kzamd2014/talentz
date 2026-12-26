"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { PrivacyNoticeLink } from "@/components/privacy-notice";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { SurveySection } from "@/lib/data/survey";
import { fill } from "@/lib/i18n/fill";
import { en, type RespondentWords } from "@/lib/i18n/respondent/en";
import { RECOMMEND_MAX } from "@/lib/privacy/extras";
import { type Answer, type Answers, COMMENT_MAX } from "@/lib/survey/answers";
import { earlyAnswers } from "@/lib/survey/early-answers";
import { showWholeField } from "@/lib/show-whole-field";
import { cn } from "@/lib/utils";
import { saveProgressAction, type SaveState, type StopReason, submitAction, type SubmitState } from "./actions";

const SCALE = [
  { value: 1, word: "scale1" },
  { value: 2, word: "scale2" },
  { value: 3, word: "scale3" },
  { value: 4, word: "scale4" },
  { value: 5, word: "scale5" },
] as const;

const AUTOSAVE_MS = 1200;
/** How long to wait before saving again after a save that never reached the server. */
const RETRY_MS = 15_000;

/**
 * A message on screen: one of Talentz's own sentences (so it follows the
 * language picked), or text an action sent back.
 */
type Note = { word: keyof RespondentWords; n?: number } | { text: string };
type SaveStatus = { kind: "idle" | "saving" | "saved" | "error"; note: Note };

const REASON_WORDS = {
  invalid: "stoppedInvalid",
  closed: "stoppedClosed",
  used: "stoppedUsed",
  code: "codeNoSaving",
} as const satisfies Record<StopReason, keyof RespondentWords>;

const noteText = (note: Note, words: RespondentWords) => ("text" in note ? note.text : fill(words[note.word], { n: note.n ?? 0 }));

export function SurveyForm({
  token,
  sections,
  initial,
  preview = false,
  actions,
  words = en,
  severalLanguages = false,
  noSaving = false,
}: {
  token: string;
  sections: SurveySection[];
  initial: Answers;
  /** The practitioner's preview: everything works on screen, but nothing is saved or sent. */
  preview?: boolean;
  /** Other server actions to save and send with (the person's own 360 ratings), already bound to their link. */
  actions?: { save: (answers: unknown) => Promise<SaveState>; submit: (answers: unknown) => Promise<SubmitState> };
  /** Talentz's own words in the reader's language, or with changes for the person rating themselves in a 360. */
  words?: RespondentWords;
  /** People can choose a language: say how that affects comments. */
  severalLanguages?: boolean;
  /** An access code: nothing is saved part way, so there is no autosave or "finish later". */
  noSaving?: boolean;
}) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: "idle", note: { text: "" } });
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState<Note | null>(null);
  const [stopped, setStopped] = useState(false);
  const [sent, setSent] = useState(false);
  const [submitting, startSubmit] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(answers);
  // True after a save that never reached the server.
  const unsaved = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  // Bumped on every failed send, so the message gets focus once it is on screen.
  const [errorShown, setErrorShown] = useState(0);
  useEffect(() => {
    if (!errorShown) return;
    errorRef.current?.focus({ preventScroll: true });
    // Firefox counts the message as in view when it is under the bar at the bottom of a phone.
    errorRef.current?.scrollIntoView?.({ block: "start" });
  }, [errorShown]);

  // Everything that needs an answer: statements, recommend scores and choices, not the open questions.
  const toAnswer = sections.flatMap((s) => s.items).filter((i) => i.type !== "comment");
  const answeredCount = toAnswer.filter((i) => answers[i.id]?.dontKnow || answers[i.id]?.rating || typeof answers[i.id]?.choice === "number").length;
  // With only statements the page says "statements"; with other questions among them, "questions".
  const mixed = sections.some((s) => s.more);

  const cancelAutosave = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const retryLater = () => {
    // Answers given with an access code are never saved part way.
    if (preview || noSaving) return;
    unsaved.current = true;
    setSaveStatus({ kind: "error", note: { word: "notSavedOffline" } });
    cancelAutosave();
    timer.current = setTimeout(() => void save(false), RETRY_MS);
  };

  const save = async (manual: boolean) => {
    cancelAutosave();
    if (preview) {
      setSaveStatus({ kind: "saved", note: { word: "previewSaved" } });
      return;
    }
    setSaveStatus({ kind: "saving", note: { word: "saving" } });
    let result: SaveState;
    try {
      result = actions ? await actions.save(latest.current) : await saveProgressAction(token, latest.current);
      unsaved.current = false;
    } catch {
      // No connection: the link still works, so keep going and try again later.
      retryLater();
      return;
    }
    if (result.ok) {
      setSaveStatus({ kind: "saved", note: { word: manual ? "savedManual" : "savedAuto" } });
    } else {
      setSaveStatus({
        kind: "error",
        note: result.reason ? { word: REASON_WORDS[result.reason] } : result.message ? { text: result.message } : { word: "notSaved" },
      });
      setStopped(true);
    }
  };

  useEffect(() => cancelAutosave, []);

  // Back online after a save that failed: save again without being asked.
  const retrySave = useEffectEvent(() => {
    if (unsaved.current && !noSaving && !stopped && !sent && !submitting) void save(false);
  });
  useEffect(() => {
    const online = () => retrySave();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);

  const update = (itemId: string, change: Answer) => {
    const next = { ...latest.current, [itemId]: change };
    latest.current = next;
    setAnswers(next);
    if (missing.includes(itemId)) setMissing(missing.filter((m) => m !== itemId));
    if (stopped || preview || noSaving) return;
    cancelAutosave();
    timer.current = setTimeout(() => void save(false), AUTOSAVE_MS);
  };

  const submit = () =>
    startSubmit(async () => {
      cancelAutosave();
      if (preview) {
        setSent(true);
        window.scrollTo({ top: 0 });
        return;
      }
      let result: SubmitState;
      try {
        result = actions ? await actions.submit(latest.current) : await submitAction(token, latest.current);
      } catch {
        // Without this the error would replace the whole page, and the answers with it.
        setError({ word: "notSentOffline" });
        setMissing([]);
        setErrorShown((n) => n + 1);
        retryLater();
        return;
      }
      if (result.ok) {
        setSent(true);
        window.scrollTo({ top: 0 });
        return;
      }
      const n = result.missing?.length ?? 0;
      if (result.reason === "missing") setError({ word: n === 1 ? (mixed ? "missingOneAll" : "missingOne") : mixed ? "missingManyAll" : "missingMany", n });
      else setError(result.reason ? { word: REASON_WORDS[result.reason] } : { text: result.message });
      setMissing(result.missing ?? []);
      if (result.done) setStopped(true);
      setErrorShown((n) => n + 1);
    });

  // Pick up answers given while the page was still loading; without this they look given but never count.
  const formRef = useRef<HTMLFormElement>(null);
  const ready = useMounted();
  const keepEarly = useEffectEvent(() => {
    if (!formRef.current) return;
    const early = earlyAnswers(formRef.current, sections.flatMap((section) => section.items), initial);
    for (const [id, answer] of Object.entries(early)) update(id, answer);
  });
  useEffect(() => keepEarly(), []);

  // Answers given with an access code stay on the page alone. On a shared tablet, Back must not bring back the last person's.
  useEffect(() => {
    if (!noSaving) return;
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, [noSaving]);

  const thanksRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (sent) thanksRef.current?.focus({ preventScroll: true });
  }, [sent]);

  if (sent) {
    return (
      <section ref={thanksRef} tabIndex={-1} aria-labelledby="thanks-heading" className="rounded-xl border bg-card p-6 shadow-sm outline-none" data-testid="survey-thanks">
        <h2 id="thanks-heading" className="text-xl font-semibold">
          {words.thanksTitle}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {preview
            ? words.previewThanks
            : words.thanksText}
        </p>
      </section>
    );
  }

  return (
    <form
      ref={formRef}
      className="space-y-8"
      // The saved answers come from the server. A browser must not put back older ones, or the last person's on a shared computer.
      autoComplete="off"
      noValidate
      onKeyUp={showWholeField}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {error ? (
        <div
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          id="survey-error"
          className="scroll-mt-6 rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm"
        >
          <p className="font-medium">{noteText(error, words)}</p>
          {missing.length ? (
            <ul className="mt-2 list-disc space-y-1 ps-5">
              {toAnswer
                .filter((i) => missing.includes(i.id))
                .map((i) => (
                  <li key={i.id}>
                    <a className="underline underline-offset-2" href={`#q-${i.id}`}>
                      <bdi>{i.text}</bdi>
                    </a>
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {sections.map((section, s) => (
        <section key={s} aria-labelledby={`section-${s}`} className="space-y-4">
          <h2 id={`section-${s}`} className="text-xl font-semibold">
            {section.name ? <bdi>{section.name}</bdi> : (section.more ? words.moreHeading : words.openHeading)}
          </h2>
          {section.more ? <p className="text-sm text-muted-foreground">{words.moreHint}</p> : null}
          {section.name === null && !section.more ? (
            <p id="open-hint" className="text-sm text-muted-foreground">
              {words.openHint}
              {severalLanguages ? ` ${words.commentsByLanguage}` : ""}
            </p>
          ) : null}
          {section.items.map((item) =>
            item.type === "rating" ? (
              <RatingQuestion
                key={item.id}
                id={item.id}
                text={item.text}
                allowDontKnow={item.allowDontKnow}
                value={answers[item.id]}
                missing={missing.includes(item.id)}
                words={words}
                onChange={(a) => update(item.id, a)}
              />
            ) : item.type === "recommend" || item.type === "choice" ? (
              <PickQuestion
                key={item.id}
                id={item.id}
                text={item.text}
                options={item.type === "choice" ? (item.options ?? []) : null}
                value={answers[item.id]}
                missing={missing.includes(item.id)}
                words={words}
                onChange={(a) => update(item.id, a)}
              />
            ) : (
              <div key={item.id} className="space-y-2 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
                <label htmlFor={`q-${item.id}`} className="block font-medium">
                  <bdi>{item.text}</bdi>
                </label>
                <Textarea
                  id={`q-${item.id}`}
                  rows={4}
                  className={CLEAR_OF_BAR}
                  aria-describedby="open-hint"
                  dir={answers[item.id]?.comment ? "auto" : undefined}
                  maxLength={COMMENT_MAX}
                  value={answers[item.id]?.comment ?? ""}
                  onChange={(e) => update(item.id, { comment: e.target.value })}
                />
              </div>
            ),
          )}
        </section>
      ))}

      <div className="bottom-0 -mx-4 space-y-3 border-t bg-background/95 px-4 py-4 backdrop-blur [@media(min-height:640px)]:sticky sm:[@media(min-height:640px)]:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0">
        <div className="flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border" aria-hidden="true">
            <div
              className="h-full rounded-full bg-brass transition-[width] motion-reduce:transition-none"
              style={{ width: `${toAnswer.length ? (answeredCount / toAnswer.length) * 100 : 0}%` }}
            />
          </div>
          <p className="text-sm text-muted-foreground" data-testid="answered-count">
            {fill(mixed ? words.answeredCountAll : words.answeredCount, { n: answeredCount, total: toAnswer.length })}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          {/* Off until the page is ready: the browser would send the form itself, with the answers in the web address. */}
          <Button type="submit" disabled={!ready || submitting || stopped} className="sm:w-auto">
            {submitting ? words.sending : words.submit}
          </Button>
          {noSaving ? null : (
            <Button type="button" variant="outline" disabled={!ready || submitting || stopped} onClick={() => void save(true)}>
              {words.saveLater}
            </Button>
          )}
        </div>
        {noSaving ? (
          <p className="text-sm text-muted-foreground" data-testid="code-no-saving">
            {words.codeNoSaving}
          </p>
        ) : null}
        <p
          role="status"
          aria-live="polite"
          data-testid="save-status"
          className={cn("min-h-5 text-sm", saveStatus.kind === "error" ? "text-destructive" : "text-muted-foreground")}
        >
          {noteText(saveStatus.note, words)}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        <PrivacyNoticeLink words={words} />
      </p>
    </form>
  );
}

/** Keeps the field with keyboard focus above the bar that sticks to the bottom of a phone. */
const CLEAR_OF_BAR = "[@media(min-height:640px)]:scroll-mb-64";

/** One answer to pick, as a card around its radio button. */
const OPTION = cn(
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border-[1.5px] border-input bg-card px-3 py-2.5 text-sm transition-colors hover:border-primary/60 hover:bg-secondary/50",
  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
  "has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:checked]:hover:bg-primary",
);

/** The card around a question that needs an answer, marked when it was missed. */
function QuestionFrame({ id, text, missing, words, children }: { id: string; text: string; missing: boolean; words: RespondentWords; children: React.ReactNode }) {
  return (
    <fieldset
      id={`q-${id}`}
      tabIndex={-1}
      aria-invalid={missing || undefined}
      aria-describedby={missing ? `q-${id}-missing` : undefined}
      className={cn(
        "scroll-mt-6 space-y-3 rounded-xl border bg-card p-4 shadow-sm sm:p-5",
        missing && "border-destructive ring-1 ring-destructive",
      )}
    >
      <legend className="sr-only">{text}</legend>
      <p aria-hidden="true" className="text-[1.0625rem] leading-snug font-medium">
        <bdi>{text}</bdi>
      </p>
      {missing ? (
        <p id={`q-${id}-missing`} className="text-sm text-destructive">
          {words.chooseAnswer}
        </p>
      ) : null}
      {children}
    </fieldset>
  );
}

/** A 0-10 recommend score (`options` null) or one choice from a list. "Prefer not to say" is always there. */
function PickQuestion({
  id,
  text,
  options,
  value,
  missing,
  words,
  onChange,
}: {
  id: string;
  text: string;
  options: string[] | null;
  value: Answer | undefined;
  missing: boolean;
  words: RespondentWords;
  onChange: (a: Answer) => void;
}) {
  const radio = (key: number | "none") => (
    <input
      type="radio"
      className={cn("size-4 shrink-0 accent-primary checked:accent-white", CLEAR_OF_BAR)}
      name={`q-${id}`}
      value={key}
      checked={key === "none" ? Boolean(value?.dontKnow) : !value?.dontKnow && value?.choice === key}
      onChange={() => onChange(key === "none" ? { dontKnow: true } : { choice: key })}
    />
  );
  const ends: Record<number, string> = { 0: words.recommendLow, [RECOMMEND_MAX]: words.recommendHigh };
  return (
    <QuestionFrame id={id} text={text} missing={missing} words={words}>
      {options ? (
        <div className="grid gap-2">
          {options.map((o, n) => (
            <label key={n} className={OPTION}>
              {radio(n)}
              <bdi className="min-w-0 wrap-anywhere">{o}</bdi>
            </label>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-4 gap-2 min-[400px]:grid-cols-6 sm:grid-cols-11 sm:gap-1.5">
            {Array.from({ length: RECOMMEND_MAX + 1 }, (_, n) => (
              <label key={n} className={cn(OPTION, "flex-col justify-center gap-1 px-1 text-center tabular-nums")}>
                {radio(n)}
                <span>
                  {n}
                  {ends[n] ? <span className="sr-only">, {ends[n]}</span> : null}
                </span>
              </label>
            ))}
          </div>
          <p aria-hidden="true" className="flex justify-between gap-4 text-sm text-muted-foreground">
            <span>0: {words.recommendLow}</span>
            <span className="text-end">
              {RECOMMEND_MAX}: {words.recommendHigh}
            </span>
          </p>
        </div>
      )}
      <label className={OPTION}>
        {radio("none")}
        <span>{words.preferNot}</span>
      </label>
    </QuestionFrame>
  );
}

function RatingQuestion({
  id,
  text,
  allowDontKnow,
  value,
  missing,
  words,
  onChange,
}: {
  id: string;
  text: string;
  allowDontKnow: boolean;
  value: Answer | undefined;
  missing: boolean;
  words: RespondentWords;
  onChange: (a: Answer) => void;
}) {
  const selected = value?.dontKnow ? "dk" : value?.rating ? String(value.rating) : "";
  const options = [
    ...SCALE.map((o) => ({ key: String(o.value), label: words[o.word] })),
    ...(allowDontKnow ? [{ key: "dk", label: words.dontKnow }] : []),
  ];
  return (
    <QuestionFrame id={id} text={text} missing={missing} words={words}>
      <div className="grid gap-2 sm:grid-cols-5 sm:gap-2">
        {options.map((o) => (
          <label
            key={o.key}
            className={cn(
              OPTION,
              "sm:flex-col sm:gap-1 sm:px-2 sm:text-center",
              o.key === "dk" && "sm:col-span-5 sm:flex-row sm:justify-center",
            )}
          >
            <input
              type="radio"
              className={cn("size-4 accent-primary checked:accent-white", CLEAR_OF_BAR)}
              name={`q-${id}`}
              value={o.key}
              checked={selected === o.key}
              onChange={() => onChange(o.key === "dk" ? { dontKnow: true } : { rating: Number(o.key) })}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </QuestionFrame>
  );
}
