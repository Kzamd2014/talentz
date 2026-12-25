"use client";

import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { PrivacyNoticeLink } from "@/components/privacy-notice";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { SurveySection } from "@/lib/data/survey";
import { type Answer, type Answers, COMMENT_MAX } from "@/lib/survey/answers";
import { cn } from "@/lib/utils";
import { saveProgressAction, type SaveState, submitAction, type SubmitState } from "./actions";

/** Words that change for the person rating themselves in a 360. */
export type SurveyCopy = { submit: string; thanksTitle: string; thanksText: string; savedManual: string };
const RESPONDENT_COPY: SurveyCopy = {
  submit: "Send my answers",
  thanksTitle: "Thank you, your answers have been sent",
  thanksText: "There's nothing more to do. You can close this page.",
  savedManual: "Saved. Open the same link from your email any time to carry on.",
};

const SCALE = [
  { value: 1, label: "Strongly disagree" },
  { value: 2, label: "Disagree" },
  { value: 3, label: "Neither agree nor disagree" },
  { value: 4, label: "Agree" },
  { value: 5, label: "Strongly agree" },
] as const;

const AUTOSAVE_MS = 1200;
/** How long to wait before saving again after a save that never reached the server. */
const RETRY_MS = 15_000;

const NOT_SAVED_OFFLINE =
  "Not saved: the connection was lost. Your answers are still on this page, and Talentz will keep trying.";
const NOT_SENT_OFFLINE =
  "We couldn't confirm that your answers were sent. They are still on this page. Check your internet connection, then send them again. If they did arrive the first time, we'll tell you.";

type SaveStatus = { kind: "idle" | "saving" | "saved" | "error"; text: string };

export function SurveyForm({
  token,
  sections,
  initial,
  preview = false,
  actions,
  copy = RESPONDENT_COPY,
  noSaving = false,
}: {
  token: string;
  sections: SurveySection[];
  initial: Answers;
  /** The practitioner's preview: everything works on screen, but nothing is saved or sent. */
  preview?: boolean;
  /** Other server actions to save and send with (the person's own 360 ratings), already bound to their link. */
  actions?: { save: (answers: unknown) => Promise<SaveState>; submit: (answers: unknown) => Promise<SubmitState> };
  copy?: SurveyCopy;
  /** An access code: nothing is saved part way, so there is no autosave or "finish later". */
  noSaving?: boolean;
}) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: "idle", text: "" });
  const [missing, setMissing] = useState<string[]>([]);
  const [error, setError] = useState("");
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
    if (errorShown) errorRef.current?.focus();
  }, [errorShown]);

  const ratingItems = sections.flatMap((s) => s.items).filter((i) => i.type === "rating");
  const answeredCount = ratingItems.filter((i) => answers[i.id]?.dontKnow || answers[i.id]?.rating).length;

  const cancelAutosave = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  const retryLater = () => {
    // Answers given with an access code are never saved part way.
    if (preview || noSaving) return;
    unsaved.current = true;
    setSaveStatus({ kind: "error", text: NOT_SAVED_OFFLINE });
    cancelAutosave();
    timer.current = setTimeout(() => void save(false), RETRY_MS);
  };

  const save = async (manual: boolean) => {
    cancelAutosave();
    if (preview) {
      setSaveStatus({ kind: "saved", text: "Preview: nothing is saved." });
      return;
    }
    setSaveStatus({ kind: "saving", text: "Saving…" });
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
      setSaveStatus({
        kind: "saved",
        text: manual ? copy.savedManual : "Your answers are saved as you go.",
      });
    } else {
      setSaveStatus({ kind: "error", text: result.message ?? "Your answers couldn't be saved." });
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
        setError(NOT_SENT_OFFLINE);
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
      setError(result.message);
      setMissing(result.missing ?? []);
      if (result.done) setStopped(true);
      setErrorShown((n) => n + 1);
    });

  const thanksRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (sent) thanksRef.current?.focus({ preventScroll: true });
  }, [sent]);

  if (sent) {
    return (
      <section ref={thanksRef} tabIndex={-1} aria-labelledby="thanks-heading" className="rounded-xl border bg-card p-6 shadow-sm outline-none" data-testid="survey-thanks">
        <h2 id="thanks-heading" className="text-xl font-semibold">
          {copy.thanksTitle}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {preview
            ? "This is the thank-you page people see. In this preview, nothing was sent or saved."
            : copy.thanksText}
        </p>
      </section>
    );
  }

  return (
    <form
      className="space-y-8"
      noValidate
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
          className="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm"
        >
          <p className="font-medium">{error}</p>
          {missing.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {ratingItems
                .filter((i) => missing.includes(i.id))
                .map((i) => (
                  <li key={i.id}>
                    <a className="underline underline-offset-2" href={`#q-${i.id}`}>
                      {i.text}
                    </a>
                  </li>
                ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {sections.map((section, s) => (
        <section key={section.name ?? "open"} aria-labelledby={`section-${s}`} className="space-y-4">
          <h2 id={`section-${s}`} className="text-xl font-semibold">
            {section.name ?? "In your own words"}
          </h2>
          {section.name === null ? (
            <p className="text-sm text-muted-foreground">These are optional. Please don&apos;t include names.</p>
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
                onChange={(a) => update(item.id, a)}
              />
            ) : (
              <div key={item.id} className="space-y-2 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
                <label htmlFor={`q-${item.id}`} className="block font-medium">
                  {item.text}
                </label>
                <Textarea
                  id={`q-${item.id}`}
                  rows={4}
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
              style={{ width: `${ratingItems.length ? (answeredCount / ratingItems.length) * 100 : 0}%` }}
            />
          </div>
          <p className="text-sm text-muted-foreground" data-testid="answered-count">
            {answeredCount} of {ratingItems.length} statements answered
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button type="submit" disabled={submitting || stopped} className="sm:w-auto">
            {submitting ? "Sending…" : copy.submit}
          </Button>
          {noSaving ? null : (
            <Button type="button" variant="outline" disabled={submitting || stopped} onClick={() => void save(true)}>
              Save and finish later
            </Button>
          )}
        </div>
        {noSaving ? (
          <p className="text-sm text-muted-foreground" data-testid="code-no-saving">
            Answers aren&apos;t saved part way when you use a code, so nobody else holding the card could see them. Send
            them when you&apos;re done.
          </p>
        ) : null}
        <p
          role="status"
          aria-live="polite"
          data-testid="save-status"
          className={cn("min-h-5 text-sm", saveStatus.kind === "error" ? "text-destructive" : "text-muted-foreground")}
        >
          {saveStatus.text}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        <PrivacyNoticeLink />
      </p>
    </form>
  );
}

function RatingQuestion({
  id,
  text,
  allowDontKnow,
  value,
  missing,
  onChange,
}: {
  id: string;
  text: string;
  allowDontKnow: boolean;
  value: Answer | undefined;
  missing: boolean;
  onChange: (a: Answer) => void;
}) {
  const selected = value?.dontKnow ? "dk" : value?.rating ? String(value.rating) : "";
  const options = [
    ...SCALE.map((o) => ({ key: String(o.value), label: o.label, num: String(o.value) })),
    ...(allowDontKnow ? [{ key: "dk", label: "Don't know", num: "" }] : []),
  ];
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
        {text}
      </p>
      {missing ? (
        <p id={`q-${id}-missing`} className="text-sm text-destructive">
          Please choose an answer.
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-5 sm:gap-2">
        {options.map((o) => (
          <label
            key={o.key}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border-[1.5px] border-input bg-card px-3 py-2.5 text-sm transition-colors hover:border-primary/60 hover:bg-secondary/50",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
              "has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:font-semibold has-[:checked]:text-primary-foreground has-[:checked]:hover:bg-primary",
              "sm:flex-col sm:gap-1 sm:px-2 sm:text-center",
              o.key === "dk" && "sm:col-span-5 sm:flex-row sm:justify-center",
            )}
          >
            <input
              type="radio"
              className="size-4 accent-primary checked:accent-white"
              name={`q-${id}`}
              value={o.key}
              checked={selected === o.key}
              onChange={() => onChange(o.key === "dk" ? { dontKnow: true } : { rating: Number(o.key) })}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
