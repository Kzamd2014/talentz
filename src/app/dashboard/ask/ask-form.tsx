"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";
import { ScrollTable } from "@/components/scroll-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Answer, Part } from "@/lib/ask/answer";
import { QUESTION_LIMIT } from "@/lib/ask/question";
import type { Asked } from "@/lib/data/ask";
import { OFFLINE, orOffline } from "@/lib/or-offline";
import { useMounted } from "@/components/report/use-mounted";
import { askAction } from "./actions";

const linkClass = "underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
/** Answers kept on the page, newest first. */
const KEPT = 10;

type Item = { id: number; question: string; answer: Answer; unused: string[]; readBy: "rules" | "ai"; notice?: string };

/** Whether to put the cursor in the question box of the next form, so leaving a subject isn't silent. */
let widened = false;

/** Leaves the survey or change the page was opened from. */
export function AskEverything() {
  return (
    <Link href="/dashboard/ask" className={linkClass} onClick={(e) => (widened = !(e.metaKey || e.ctrlKey || e.shiftKey))}>
      ask about everything
    </Link>
  );
}

export function AskForm({ examples, about }: { examples: string[]; about: string | null }) {
  const ready = useMounted();
  const [question, setQuestion] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  // Numbered, so the same message is read out again.
  const [error, setErrorState] = useState({ text: "", n: 0 });
  const setError = (text: string) => setErrorState((before) => ({ text, n: before.n + 1 }));
  const [status, setStatus] = useState("");
  const [pending, start] = useTransition();
  const box = useRef<HTMLInputElement>(null);
  const newest = useRef<HTMLHeadingElement>(null);
  const focusOn = useRef<"answer" | "question" | null>(null);
  const next = useRef(1);
  useEffect(() => {
    if (!focusOn.current) return;
    (focusOn.current === "answer" ? newest : box).current?.focus();
    // On a phone the heading would otherwise land at the bottom, with the answer below the screen.
    if (focusOn.current === "answer") newest.current?.scrollIntoView?.({ block: "start" });
    focusOn.current = null;
  });

  useEffect(() => {
    if (!ready || about || !widened) return;
    widened = false;
    box.current?.focus();
  }, [ready, about]);

  const send = (asked: string) => {
    if (pending) return;
    setError("");
    if (!asked.trim()) {
      setError("Type a question first.");
      focusOn.current = "question";
      return;
    }
    setStatus("Looking through your results.");
    start(async () => {
      const result = await orOffline<Asked>(askAction(asked, about), { ok: false, error: OFFLINE });
      setStatus("");
      if (result.ok) {
        const item = { id: next.current++, question: asked.trim(), answer: result.answer, unused: result.unused, readBy: result.readBy, notice: result.notice };
        setItems((before) => [item, ...before].slice(0, KEPT));
        focusOn.current = "answer";
      } else {
        setError(result.error);
        focusOn.current = "question";
      }
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(question);
  };

  return (
    <div className="space-y-10">
      <div className="space-y-5">
        <form onSubmit={submit} className="space-y-2">
          <Label htmlFor="ask-question">Your question</Label>
          <div className="flex flex-wrap gap-3">
            <Input
              id="ask-question"
              ref={box}
              value={question}
              disabled={!ready}
              autoComplete="off"
              className="h-11 min-w-0 flex-1 basis-72"
              aria-invalid={error.text ? true : undefined}
              aria-describedby={error.text ? "ask-hint ask-error" : "ask-hint"}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (error.text) setError("");
              }}
            />
            <Button type="submit" className="h-11 px-6 aria-disabled:opacity-60" aria-disabled={pending || undefined}>
              {pending ? "Looking…" : "Ask"}
            </Button>
          </div>
          <p id="ask-hint" className="text-sm text-muted-foreground">
            Up to {QUESTION_LIMIT} characters.
          </p>
          {error.text ? (
            <p key={error.n} id="ask-error" role="alert" className="text-sm text-destructive">
              {error.text}
            </p>
          ) : null}
          <p role="status" className="sr-only">
            {status}
          </p>
        </form>
        {examples.length ? (
          <div className="space-y-2">
            <h2 id="ask-examples" className="text-sm font-medium">
              Try one of these
            </h2>
            <ul aria-labelledby="ask-examples" className="flex flex-wrap gap-2" data-testid="ask-examples">
              {examples.map((e) => (
                <li key={e}>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-9 py-2 text-left whitespace-normal aria-disabled:opacity-60"
                    disabled={!ready}
                    aria-disabled={pending || undefined}
                    onClick={() => {
                      setQuestion(e);
                      send(e);
                    }}
                  >
                    {e}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm" data-testid="ask-empty">
            There is nothing to ask about yet.{" "}
            <Link href="/dashboard/assessments/new" className={linkClass}>
              Start an assessment
            </Link>{" "}
            and come back once 5 people have answered.
          </p>
        )}
      </div>

      {items.length ? (
        <ol aria-label="Answers, newest first" className="space-y-10" data-testid="ask-answers">
          {items.map((item, n) => (
            <li key={item.id}>
              <AnswerView item={item} headingRef={n === 0 ? newest : undefined} />
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function AnswerView({ item, headingRef }: { item: Item; headingRef?: React.Ref<HTMLHeadingElement> }) {
  const { answer, unused } = item;
  return (
    <section aria-labelledby={`answer-${item.id}`} className="space-y-4" data-testid="ask-answer">
      <div className="space-y-1">
        <h2
          id={`answer-${item.id}`}
          ref={headingRef}
          tabIndex={-1}
          aria-describedby={`answer-${item.id}-about`}
          className="scroll-mt-6 text-2xl font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          {item.question}
        </h2>
        {answer.state === "answered" ? (
          <p id={`answer-${item.id}-about`} className="text-sm text-muted-foreground" data-testid="ask-reading">
            {item.readBy === "ai" ? "Your AI provider matched this to: " : "Talentz looked up: "}
            {answer.reading}.
            {unused.length ? ` ${item.readBy === "ai" ? "Words Talentz doesn't know" : "It didn't use"}: ${unused.join(", ")}. If that is a person, Talentz answers about groups, never about one person.` : ""}
          </p>
        ) : null}
        {item.notice ? <p className="text-sm">{item.notice}</p> : null}
      </div>
      {answer.state === "refused" ? (
        <p id={`answer-${item.id}-about`} className="max-w-prose rounded-xl border bg-secondary p-4 text-sm" data-testid="ask-refused">
          {answer.message}
        </p>
      ) : (
        <>
          {answer.parts.map((part, n) => (
            <PartView key={n} part={part} />
          ))}
          {answer.notes.map((note) => (
            <p key={note} className="text-sm text-muted-foreground">
              {note}
            </p>
          ))}
        </>
      )}
    </section>
  );
}

function PartView({ part }: { part: Part }) {
  const { table } = part;
  return (
    <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm sm:p-6" data-testid="ask-part">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">{part.title}</h3>
        {part.basis ? <p className="text-sm text-muted-foreground">{part.basis}</p> : null}
      </div>
      <div className="max-w-prose space-y-2">
        {part.sentences.map((s) => (
          <p key={s}>{s}</p>
        ))}
      </div>
      {table?.rows.length ? (
        <ScrollTable label={table.caption} className="relative rounded-lg border">
          <table className="w-full text-sm wrap-normal">
            <caption className="sr-only">{table.caption}</caption>
            <thead>
              <tr className="border-b bg-secondary/60 text-left">
                {table.columns.map((c) => (
                  <th key={c} scope="col" className="px-4 py-2 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-medium">
                    {row[0]}
                  </th>
                  {row.slice(1).map((value, c) => (
                    <td key={c} className="px-4 py-2 tabular-nums">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      ) : null}
      {part.notes.length ? (
        <ul className="max-w-prose space-y-1 text-sm text-muted-foreground">
          {part.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm font-medium">
        <Link href={part.link.href} className={linkClass}>
          {part.link.label}
          {part.basis ? <span className="sr-only"> for {part.title}</span> : null}
        </Link>
      </p>
    </div>
  );
}
