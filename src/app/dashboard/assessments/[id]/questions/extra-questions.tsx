"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DraftExtra, LIMITS, RECOMMEND_QUESTION } from "@/lib/builder/draft";

// The same names as in the messages from saving (see src/lib/builder/draft.ts).
const heading = (q: DraftExtra, n: number) =>
  q.type === "recommend" ? `Recommend question ${n + 1}: a score from 0 to 10` : `Choice question ${n + 1}: one from a list`;

/** Focus the first of these that is there and can be used, once the list has changed. */
const focusFirst = (...ids: string[]) =>
  setTimeout(() => ids.map((id) => document.getElementById(id)).find((el) => el && !(el as HTMLButtonElement).disabled)?.focus());

function swap<T>(list: T[], index: number, by: -1 | 1): T[] {
  const copy = [...list];
  [copy[index], copy[index + by]] = [copy[index + by], copy[index]];
  return copy;
}

/** The builder's section for recommend scores and single-choice questions. */
export function ExtraQuestions({ questions, onChange }: { questions: DraftExtra[]; onChange: (next: DraftExtra[]) => void }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const edit = (index: number, change: Partial<DraftExtra>) => onChange(questions.map((q, n) => (n === index ? { ...q, ...change } : q)));
  const add = (type: DraftExtra["type"]) => {
    const id = crypto.randomUUID();
    setFocusId(id);
    onChange([...questions, type === "recommend" ? { id, type, text: RECOMMEND_QUESTION, options: [] } : { id, type, text: "", options: ["", ""] }]);
  };
  const [note, setNote] = useState("");
  const move = (n: number, by: -1 | 1) => {
    const { id } = questions[n];
    onChange(swap(questions, n, by));
    setNote(`Question ${n + 1} moved to ${n + by + 1} of ${questions.length}.`);
    focusFirst(...(by < 0 ? ["up", "down"] : ["down", "up"]).map((way) => `x-${id}-${way}`));
  };
  const remove = (n: number) => {
    const next = questions[n + 1] ?? questions[n - 1];
    setFocusId(null);
    onChange(questions.filter((_, k) => k !== n));
    setNote(`Question ${n + 1} removed.`);
    focusFirst(next ? `x-${next.id}` : "add-recommend");
  };
  const full = questions.length >= LIMITS.extraQuestions;

  return (
    <section aria-labelledby="extras-heading" className="space-y-4">
      <div className="max-w-2xl space-y-1">
        <h2 id="extras-heading" className="text-xl font-semibold">
          Recommend and choice questions
        </h2>
        <p className="text-sm text-muted-foreground">
          Asked after the statements, and always with a &ldquo;Prefer not to say&rdquo;. Results are for everyone together, never by group. A
          choice picked by fewer than 5 people is hidden, so in a small team offer only a few choices.
        </p>
      </div>
      {questions.length ? (
        <ol className="space-y-4">
          {questions.map((q, n) => {
            const label = `question ${n + 1}`;
            return (
              <li key={q.id} className="rounded-xl border bg-card p-5 shadow-sm">
                <fieldset className="space-y-4">
                  <legend className="sr-only">{heading(q, n)}</legend>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p aria-hidden="true" className="text-sm font-medium">
                      {heading(q, n)}
                    </p>
                    <div className="flex gap-1">
                      <Button type="button" variant="ghost" size="icon" id={`x-${q.id}-up`} aria-label={`Move ${label} up`} disabled={n === 0} onClick={() => move(n, -1)}>
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        id={`x-${q.id}-down`}
                        aria-label={`Move ${label} down`}
                        disabled={n === questions.length - 1}
                        onClick={() => move(n, 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${label}`} onClick={() => remove(n)}>
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`x-${q.id}`}>Question</Label>
                    <Textarea
                      id={`x-${q.id}`}
                      rows={2}
                      className="min-h-0"
                      value={q.text}
                      autoFocus={focusId === q.id}
                      aria-describedby={q.type === "recommend" ? `x-${q.id}-hint` : undefined}
                      onChange={(e) => edit(n, { text: e.target.value })}
                    />
                    {q.type === "recommend" ? (
                      <p id={`x-${q.id}-hint`} className="text-sm text-muted-foreground">
                        Start with &ldquo;How likely&rdquo;. People answer from 0 (not at all likely) to 10 (extremely likely).
                      </p>
                    ) : null}
                  </div>
                  {q.type === "choice" ? <Choices id={q.id} options={q.options} onChange={(options) => edit(n, { options })} /> : null}
                </fieldset>
              </li>
            );
          })}
        </ol>
      ) : null}
      <p role="status" className="sr-only">
        {note}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button id="add-recommend" type="button" variant="outline" size="sm" disabled={full} onClick={() => add("recommend")}>
          <Plus /> Add recommend score
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={full} onClick={() => add("choice")}>
          <Plus /> Add choice question
        </Button>
      </div>
    </section>
  );
}

function Choices({ id, options, onChange }: { id: string; options: string[]; onChange: (next: string[]) => void }) {
  const [added, setAdded] = useState(false);
  const [note, setNote] = useState("");
  const field = (n: number) => `x-${id}-${n}`;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">Choices</legend>
      <ol className="space-y-2">
        {options.map((o, n) => (
          <li key={n} className="flex items-center gap-2">
            <Label htmlFor={`x-${id}-${n}`} className="sr-only">{`Choice ${n + 1}`}</Label>
            <Input
              id={`x-${id}-${n}`}
              value={o}
              maxLength={LIMITS.optionText}
              autoFocus={added && n === options.length - 1}
              onChange={(e) => onChange(options.map((x, k) => (k === n ? e.target.value : x)))}
            />
            <Button type="button" variant="ghost" size="icon" aria-label={`Move choice ${n + 1} up`} id={`${field(n)}-up`} disabled={n === 0} onClick={() => {
              onChange(swap(options, n, -1));
              setNote(`Choice ${n + 1} moved to ${n} of ${options.length}.`);
              focusFirst(`${field(n - 1)}-up`, field(n - 1));
            }}>
              <ArrowUp />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove choice ${n + 1}`}
              disabled={options.length <= 2}
              onClick={() => {
                setAdded(false);
                onChange(options.filter((_, k) => k !== n));
                setNote(`Choice ${n + 1} removed.`);
                focusFirst(field(Math.min(n, options.length - 2)));
              }}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ol>
      <p role="status" className="sr-only">
        {note}
      </p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={options.length >= LIMITS.options}
        onClick={() => {
          setAdded(true);
          onChange([...options, ""]);
        }}
      >
        <Plus /> Add choice
      </Button>
    </fieldset>
  );
}
