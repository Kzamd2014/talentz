"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DraftExtra, LIMITS, RECOMMEND_QUESTION } from "@/lib/builder/draft";

const KIND = { recommend: "Recommend score, 0 to 10", choice: "One choice from a list" };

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
                  <legend className="sr-only">{`${KIND[q.type]}, ${label}`}</legend>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p aria-hidden="true" className="text-sm font-medium">
                      {KIND[q.type]}
                    </p>
                    <div className="flex gap-1">
                      <Button type="button" variant="ghost" size="icon" aria-label={`Move ${label} up`} disabled={n === 0} onClick={() => onChange(swap(questions, n, -1))}>
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Move ${label} down`}
                        disabled={n === questions.length - 1}
                        onClick={() => onChange(swap(questions, n, 1))}
                      >
                        <ArrowDown />
                      </Button>
                      <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${label}`} onClick={() => onChange(questions.filter((_, k) => k !== n))}>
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
                        Start with &ldquo;How likely&rdquo;: people answer from 0, &ldquo;Not at all likely&rdquo;, to 10, &ldquo;Extremely likely&rdquo;.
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
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={full} onClick={() => add("recommend")}>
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
            <Button type="button" variant="ghost" size="icon" aria-label={`Move choice ${n + 1} up`} disabled={n === 0} onClick={() => onChange(swap(options, n, -1))}>
              <ArrowUp />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove choice ${n + 1}`}
              disabled={options.length <= 2}
              onClick={() => onChange(options.filter((_, k) => k !== n))}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ol>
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
