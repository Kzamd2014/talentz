"use client";

import { useWarnUnsaved } from "@/lib/use-warn-unsaved";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AssessmentDraft, DraftCompetency } from "@/lib/builder/draft";
import { OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { showWholeField } from "@/lib/show-whole-field";
import { ExtraQuestions } from "./extra-questions";
import { focusFirst, focusMoved } from "@/lib/list-focus";
import { saveDraftAction, type SaveState } from "../../actions";

const TARGETS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

const newId = () => crypto.randomUUID();

function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[to]] = [copy[to], copy[index]];
  return copy;
}

const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-3 text-base md:text-sm shadow-xs focus-visible:outline-hidden focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring";

export function Builder({
  assessmentId,
  initialDraft,
  templateName,
  readOnly,
  is360 = false,
}: {
  assessmentId: string;
  initialDraft: AssessmentDraft;
  templateName: string | null;
  readOnly: boolean;
  /** A 360 has only statements and open questions. */
  is360?: boolean;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [dirty, setDirty] = useState(false);
  useWarnUnsaved(dirty);
  const [result, setResult] = useState<SaveState>({});
  const [saving, startSaving] = useTransition();
  const [focusId, setFocusId] = useState<string | null>(null);

  const update = (change: (d: AssessmentDraft) => AssessmentDraft) => {
    setDraft((d) => change(d));
    setDirty(true);
  };
  const updateCompetency = (index: number, change: (c: DraftCompetency) => DraftCompetency) =>
    update((d) => ({ ...d, competencies: d.competencies.map((c, i) => (i === index ? change(c) : c)) }));

  // Tell screen readers what a move or removal did, and keep the keyboard next to it.
  const [note, setNote] = useState("");
  const moved = (rowId: string, what: string, index: number, by: -1 | 1, total: number) => {
    setNote(`${what} moved to ${index + by + 1} of ${total}.`);
    focusMoved(rowId, by);
  };
  const removed = (what: string, neighbour: string | null, addButton: string) => {
    setFocusId(null);
    setNote(`${what} removed.`);
    focusFirst(...(neighbour ? [neighbour] : []), addButton);
  };
  const neighbour = (list: { id: string }[], index: number) => (list[index + 1] ?? list[index - 1])?.id;

  const save = () => {
    // Clear the last message, so the same one is announced again if this save fails too.
    setResult({});
    startSaving(async () => {
      const outcome = await orOffline(saveDraftAction(assessmentId, JSON.stringify(draft)), { errors: [OFFLINE_KEPT] });
      setResult(outcome);
      if (outcome.ok) setDirty(false);
    });
  };

  // Typing before the page is ready would be lost.
  const locked = !useMounted() || readOnly;

  return (
    <form
      // The margin keeps a control reached with Tab clear of the Save bar.
      className="space-y-8 [&_:is(input,select,textarea,button)]:scroll-mb-32"
      onKeyUp={showWholeField}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <h1 className="text-2xl font-semibold">Questions</h1>
      <div className="space-y-2">
        <Label htmlFor="assessment-name">Assessment name</Label>
        <Input
          id="assessment-name"
          value={draft.name}
          disabled={locked}
          onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
          className="text-lg"
        />
        <p className="text-sm text-muted-foreground">
          {readOnly
            ? "This assessment has been opened, so its questions can't be changed. That keeps everyone's answers comparable."
            : `Draft${templateName ? `, started from the ${templateName} template. Changes here don't change the template.` : "."} Every statement is answered on a 1 to 5 scale.`}
        </p>
      </div>

      <section aria-labelledby="sections-heading" className="space-y-4">
        <h2 id="sections-heading" className="text-xl font-semibold">
          Competencies and themes
        </h2>

        {draft.competencies.length === 0 ? (
          <p className="text-sm text-muted-foreground">No competencies or themes yet.</p>
        ) : null}

        <ol className="space-y-4">
          {draft.competencies.map((c, ci) => {
            const label = c.name || `Section ${ci + 1}`;
            return (
              <li key={c.id} className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
                <fieldset className="space-y-4" disabled={locked}>
                  <legend className="sr-only">{label}</legend>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-48 flex-1 space-y-2">
                      <Label htmlFor={`c-${c.id}-name`}>Name</Label>
                      <Input
                        id={`c-${c.id}-name`}
                        value={c.name}
                        autoFocus={focusId === c.id}
                        onChange={(e) => updateCompetency(ci, (x) => ({ ...x, name: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`c-${c.id}-target`}>Target (1 to 5)</Label>
                      <select
                        id={`c-${c.id}-target`}
                        className={selectClass}
                        value={c.targetLevel ?? ""}
                        onChange={(e) =>
                          updateCompetency(ci, (x) => ({
                            ...x,
                            targetLevel: e.target.value === "" ? null : Number(e.target.value),
                          }))
                        }
                      >
                        <option value="">No target</option>
                        {TARGETS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        id={`c-${c.id}-up`}
                        aria-label={`Move ${label} up`}
                        disabled={ci === 0}
                        onClick={() => {
                          update((d) => ({ ...d, competencies: move(d.competencies, ci, -1) }));
                          moved(`c-${c.id}`, label, ci, -1, draft.competencies.length);
                        }}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        id={`c-${c.id}-down`}
                        aria-label={`Move ${label} down`}
                        disabled={ci === draft.competencies.length - 1}
                        onClick={() => {
                          update((d) => ({ ...d, competencies: move(d.competencies, ci, 1) }));
                          moved(`c-${c.id}`, label, ci, 1, draft.competencies.length);
                        }}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={`Remove ${label}`}
                        onClick={() => {
                          const next = neighbour(draft.competencies, ci);
                          update((d) => ({ ...d, competencies: d.competencies.filter((_, i) => i !== ci) }));
                          removed(label, next ? `c-${next}-name` : null, "add-section");
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`c-${c.id}-description`}>Description (optional)</Label>
                    <Textarea
                      id={`c-${c.id}-description`}
                      rows={2}
                      value={c.description}
                      onChange={(e) => updateCompetency(ci, (x) => ({ ...x, description: e.target.value }))}
                    />
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-sm font-medium">Statements</h3>
                    <ol className="space-y-3">
                      {c.items.map((it, ii) => {
                        const itemLabel = `statement ${ii + 1} in ${label}`;
                        return (
                          <li key={it.id} className="space-y-2 rounded-md bg-muted/50 p-3">
                            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2">
                              <div className="sm:flex-1">
                                <Label htmlFor={`i-${it.id}`} className="sr-only">
                                  {`Statement ${ii + 1}`}
                                </Label>
                                <Textarea
                                  id={`i-${it.id}`}
                                  rows={2}
                                  value={it.text}
                                  autoFocus={focusId === it.id}
                                  onChange={(e) =>
                                    updateCompetency(ci, (x) => ({
                                      ...x,
                                      items: x.items.map((y, k) => (k === ii ? { ...y, text: e.target.value } : y)),
                                    }))
                                  }
                                />
                              </div>
                              <div className="flex gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  id={`i-${it.id}-up`}
                                  aria-label={`Move ${itemLabel} up`}
                                  disabled={ii === 0}
                                  onClick={() => {
                                    updateCompetency(ci, (x) => ({ ...x, items: move(x.items, ii, -1) }));
                                    moved(`i-${it.id}`, `Statement ${ii + 1}`, ii, -1, c.items.length);
                                  }}
                                >
                                  <ArrowUp />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  id={`i-${it.id}-down`}
                                  aria-label={`Move ${itemLabel} down`}
                                  disabled={ii === c.items.length - 1}
                                  onClick={() => {
                                    updateCompetency(ci, (x) => ({ ...x, items: move(x.items, ii, 1) }));
                                    moved(`i-${it.id}`, `Statement ${ii + 1}`, ii, 1, c.items.length);
                                  }}
                                >
                                  <ArrowDown />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Remove ${itemLabel}`}
                                  onClick={() => {
                                    const next = neighbour(c.items, ii);
                                    updateCompetency(ci, (x) => ({ ...x, items: x.items.filter((_, k) => k !== ii) }));
                                    removed(`Statement ${ii + 1}`, next ? `i-${next}` : null, `add-statement-${c.id}`);
                                  }}
                                >
                                  <Trash2 />
                                </Button>
                              </div>
                            </div>
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                className="size-4 accent-primary"
                                checked={it.allowDontKnow}
                                onChange={(e) =>
                                  updateCompetency(ci, (x) => ({
                                    ...x,
                                    items: x.items.map((y, k) =>
                                      k === ii ? { ...y, allowDontKnow: e.target.checked } : y,
                                    ),
                                  }))
                                }
                              />
                              Offer &quot;Don&apos;t know&quot;
                              <span className="sr-only">{` for ${itemLabel}`}</span>
                            </label>
                          </li>
                        );
                      })}
                    </ol>
                    <Button
                      id={`add-statement-${c.id}`}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        const id = newId();
                        setFocusId(id);
                        updateCompetency(ci, (x) => ({
                          ...x,
                          items: [...x.items, { id, text: "", allowDontKnow: true }],
                        }));
                      }}
                    >
                      <Plus /> Add statement<span className="sr-only">{` to ${label}`}</span>
                    </Button>
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>

        {!readOnly ? (
          <Button
            id="add-section"
            disabled={locked}
            type="button"
            variant="outline"
            onClick={() => {
              const id = newId();
              setFocusId(id);
              update((d) => ({
                ...d,
                competencies: [
                  ...d.competencies,
                  { id, name: "", description: "", targetLevel: 4, items: [{ id: newId(), text: "", allowDontKnow: true }] },
                ],
              }));
            }}
          >
            <Plus /> Add competency or theme
          </Button>
        ) : null}
      </section>

      {is360 || readOnly ? null : (
        <fieldset disabled={locked}>
          <ExtraQuestions questions={draft.extraQuestions} onChange={(extraQuestions) => update((d) => ({ ...d, extraQuestions }))} />
        </fieldset>
      )}

      <section aria-labelledby="comments-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="comments-heading" className="text-xl font-semibold">
            Open questions
          </h2>
          <p className="text-sm text-muted-foreground">People answer these in their own words. Answers are only shown once 5 or more people respond.</p>
        </div>
        <fieldset disabled={locked} className="space-y-3">
          <legend className="sr-only">Open questions</legend>
          <ol className="space-y-3">
            {draft.commentQuestions.map((q, qi) => (
              <li key={q.id} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
                <div className="flex-1 basis-full sm:basis-0">
                  <Label htmlFor={`q-${q.id}`} className="sr-only">{`Open question ${qi + 1}`}</Label>
                  <Input
                    id={`q-${q.id}`}
                    value={q.text}
                    autoFocus={focusId === q.id}
                    onChange={(e) =>
                      update((d) => ({
                        ...d,
                        commentQuestions: d.commentQuestions.map((y, k) => (k === qi ? { ...y, text: e.target.value } : y)),
                      }))
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  id={`q-${q.id}-up`}
                  aria-label={`Move open question ${qi + 1} up`}
                  disabled={qi === 0}
                  onClick={() => {
                    update((d) => ({ ...d, commentQuestions: move(d.commentQuestions, qi, -1) }));
                    moved(`q-${q.id}`, `Open question ${qi + 1}`, qi, -1, draft.commentQuestions.length);
                  }}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  id={`q-${q.id}-down`}
                  aria-label={`Move open question ${qi + 1} down`}
                  disabled={qi === draft.commentQuestions.length - 1}
                  onClick={() => {
                    update((d) => ({ ...d, commentQuestions: move(d.commentQuestions, qi, 1) }));
                    moved(`q-${q.id}`, `Open question ${qi + 1}`, qi, 1, draft.commentQuestions.length);
                  }}
                >
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove open question ${qi + 1}`}
                  onClick={() => {
                    const next = neighbour(draft.commentQuestions, qi);
                    update((d) => ({ ...d, commentQuestions: d.commentQuestions.filter((_, k) => k !== qi) }));
                    removed(`Open question ${qi + 1}`, next ? `q-${next}` : null, "add-open-question");
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ol>
          {!readOnly ? (
            <Button
                      id="add-open-question"
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const id = newId();
                setFocusId(id);
                update((d) => ({ ...d, commentQuestions: [...d.commentQuestions, { id, text: "" }] }));
              }}
            >
              <Plus /> Add open question
            </Button>
          ) : null}
        </fieldset>
      </section>

      <p role="status" className="sr-only">
        {note}
      </p>

      {!readOnly ? (
        <div className="sticky bottom-0 flex flex-wrap items-center gap-4 border-t bg-background py-4">
          <Button type="submit" disabled={locked} busy={saving}>
            {saving ? "Saving…" : "Save draft"}
          </Button>
          <div aria-live="polite" className="text-sm">
            {result.errors?.length ? (
              <ul className="list-disc space-y-1 pl-5 text-destructive">
                {result.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ) : dirty ? (
              <span className="text-muted-foreground">Unsaved changes</span>
            ) : result.ok ? (
              <span className="text-muted-foreground">Draft saved</span>
            ) : null}
          </div>
          {!dirty && !saving && !result.errors?.length ? (
            <Link
              href={`/dashboard/assessments/${assessmentId}/people`}
              className="inline-block py-1 text-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              Next: {is360 ? "add raters" : "add people"}
            </Link>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
