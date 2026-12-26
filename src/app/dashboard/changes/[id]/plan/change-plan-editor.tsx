"use client";

import { useWarnUnsaved } from "@/lib/use-warn-unsaved";
import { useEffect, useRef, useState, useTransition } from "react";
import { newActionId, PlanTrackingFields, selectClass } from "@/components/plan-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ChangePlanStage } from "@/db/schema";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { withIds, type PlanProgress } from "@/lib/plan/progress";
import { OFFLINE, OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { CHANGE_PLAN_LIMITS, type ChangePlanItem, MAX_CHANGE_ITEMS, STAGE_WORDS, STAGES } from "@/lib/changes/plan";
import { draftAiChangePlanAction, resetChangePlanAction, saveChangePlanAction } from "./actions";

/** `status` is sent only once it is changed here, so a status set elsewhere meanwhile isn't overwritten. */
type Row = ChangePlanItem & { key: number; status: ActionStatus; statusChanged?: boolean };

const STAGE_HINTS: Record<ChangePlanStage, string> = {
  prepare: "Before go-live",
  launch: "Around go-live",
  sustain: "After go-live",
};
/** Keep actions grouped by stage; the order within a stage is kept. */
const byStage = (rows: Row[]) => [...rows].sort((a, b) => STAGES.indexOf(a.stage) - STAGES.indexOf(b.stage));

export function ChangePlanEditor({ changeId, initial, progress = {}, saved, aiEnabled }: { changeId: string; initial: ChangePlanItem[]; progress?: PlanProgress; saved: boolean; aiEnabled: boolean }) {
  const nextKey = useRef(initial.length);
  const [rows, setRows] = useState<Row[]>(withIds(initial).map((item, key) => ({ ...item, key, status: progress[item.id]?.status ?? "not_started" })));
  const [status, setStatus] = useState<{ kind: "idle" | "ok" | "error"; text: string }>({ kind: "idle", text: "" });
  const [dirty, setDirty] = useState(false);
  const agreeToLeave = useWarnUnsaved(dirty);
  const [pending, start] = useTransition();
  const [drafting, setDrafting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [fromAi, setFromAi] = useState(false);
  // The action whose title is missing, so its field can be marked.
  const [invalidKey, setInvalidKey] = useState<number | null>(null);
  // The id of the control to focus once React has drawn the change.
  const focusId = useRef<string | null>(null);
  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  });
  // Keep the keyboard in place as the Start over buttons swap.
  const asked = useRef(false);
  useEffect(() => {
    if (confirming) document.getElementById("reset-keep")?.focus();
    else if (asked.current) document.getElementById("reset-start")?.focus();
    asked.current = asked.current || confirming;
  }, [confirming]);

  /** Where an action sits on screen, e.g. "Sustain action 2 of 3". */
  const place = (list: Row[], key: number) => {
    const row = list.find((r) => r.key === key)!;
    const inStage = list.filter((r) => r.stage === row.stage);
    return { stage: row.stage, n: inStage.findIndex((r) => r.key === key), of: inStage.length, inStage };
  };
  const placeWords = (list: Row[], key: number) => {
    const p = place(list, key);
    return `${STAGE_WORDS[p.stage]} action ${p.n + 1} of ${p.of}`;
  };

  const change = (next: Row[], message = "") => {
    const sorted = byStage(next);
    setRows(sorted);
    setDirty(true);
    setStatus({ kind: "idle", text: message });
    return sorted;
  };
  const update = (key: number, patch: Partial<Row>) => {
    if (key === invalidKey && patch.title?.trim()) setInvalidKey(null);
    change(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };
  const setStage = (key: number, stage: ChangePlanStage) => {
    const next = byStage(rows.map((r) => (r.key === key ? { ...r, stage } : r)));
    change(next, `Moved. It is now ${placeWords(next, key)}.`);
    // The action moves to its new stage; keep focus on its stage menu.
    focusId.current = `stage-${key}`;
  };
  const move = (index: number, by: -1 | 1) => {
    const next = [...rows];
    const key = next[index].key;
    [next[index], next[index + by]] = [next[index + by], next[index]];
    const sorted = change(next, `Moved. It is now ${placeWords(next, key)}.`);
    // Stay on the same button unless it is now turned off at the top or bottom.
    const p = place(sorted, key);
    const atEdge = by === -1 ? p.n === 0 : p.n === p.of - 1;
    const dir = by === -1 ? (atEdge ? "down" : "up") : atEdge ? "up" : "down";
    focusId.current = p.of > 1 ? `move-${dir}-${key}` : `remove-${key}`;
  };
  const remove = (key: number) => {
    const p = place(rows, key);
    const neighbour = p.inStage[p.n + 1] ?? p.inStage[p.n - 1];
    if (key === invalidKey) setInvalidKey(null);
    change(
      rows.filter((r) => r.key !== key),
      `${STAGE_WORDS[p.stage]} action ${p.n + 1} removed.`,
    );
    focusId.current = neighbour ? `remove-${neighbour.key}` : `add-${p.stage}`;
  };
  const add = (stage: ChangePlanStage) => {
    const key = nextKey.current++;
    change([...rows, { key, id: newActionId(key), stage, title: "", status: "not_started" }]);
    focusId.current = `title-${key}`;
  };

  const save = () => {
    // Catch a blank title here so the right field can be marked and focused.
    const blank = rows.find((r) => !r.title.trim());
    if (blank) {
      setInvalidKey(blank.key);
      const p = place(rows, blank.key);
      setStatus({ kind: "error", text: `${STAGE_WORDS[p.stage]} action ${p.n + 1} needs a title.` });
      focusId.current = `title-${blank.key}`;
      // Draw again so the focus effect runs even when nothing else changed.
      setRows([...rows]);
      return;
    }
    setInvalidKey(null);
    // Replace the last message, so the same one is announced again if this save fails too.
    setStatus({ kind: "idle", text: "Saving…" });
    const sent = new Map(rows.map((r) => [r.id, r.status]));
    start(async () => {
      const result = await orOffline(
        saveChangePlanAction(
          changeId,
          { items: rows.map((r) => ({ id: r.id, stage: r.stage, title: r.title, detail: r.detail, owner: r.owner, due: r.due, stakeholder: r.stakeholder, ...(r.statusChanged ? { status: r.status } : {}) })) },
          fromAi,
        ),
        { error: OFFLINE_KEPT },
      );
      if (result.ok) {
        setDirty(false);
        setRows((now) => now.map((r) => ({ ...r, statusChanged: r.statusChanged && sent.get(r.id) !== r.status })));
        setStatus({ kind: "ok", text: "Plan saved. You can download it for Asana or Jira below." });
      } else setStatus({ kind: "error", text: result.error ?? "The plan couldn't be saved." });
    });
  };

  const draftWithAi = () => {
    setDrafting(true);
    setStatus({ kind: "idle", text: "Asking the AI. This can take up to a minute." });
    start(async () => {
      const result = await orOffline(draftAiChangePlanAction(changeId), { error: OFFLINE });
      if (result.items) {
        change(
          result.items.map((item) => {
            const key = nextKey.current++;
            return { ...item, key, id: newActionId(key), status: "not_started" as const };
          }),
        );
        setFromAi(!result.error);
      }
      if (result.error) setStatus({ kind: "error", text: result.error });
      else setStatus({ kind: "ok", text: "Drafted with AI. Check and edit it, then save. Nothing is saved until you do." });
      setDrafting(false);
    });
  };

  const reset = () =>
    start(async () => {
      const result = await orOffline(resetChangePlanAction(changeId), { error: OFFLINE });
      if (result.ok) {
        agreeToLeave();
        window.location.reload();
      } else setStatus({ kind: "error", text: result.error ?? "Couldn't start over." });
    });

  const full = rows.length >= MAX_CHANGE_ITEMS;
  return (
    <div className="space-y-8">
      {STAGES.map((stage) => {
        const inStage = rows.map((r, index) => ({ r, index })).filter(({ r }) => r.stage === stage);
        return (
          <section key={stage} aria-labelledby={`stage-heading-${stage}`} className="space-y-3" data-testid={`stage-${stage}`}>
            <h2 id={`stage-heading-${stage}`} className="text-xl font-semibold">
              {STAGE_WORDS[stage]} <span className="text-sm font-normal text-muted-foreground">({STAGE_HINTS[stage].toLowerCase()})</span>
            </h2>
            {inStage.length === 0 ? (
              <p className="text-sm text-muted-foreground">No actions in this stage yet.</p>
            ) : (
              <ol className="space-y-4">
                {inStage.map(({ r, index }, n) => {
                  const label = `${STAGE_WORDS[stage]} action ${n + 1}`;
                  const named = r.title.trim() || label;
                  const invalid = r.key === invalidKey;
                  return (
                    <li key={r.key} className="rounded-xl border bg-card p-4 shadow-sm sm:p-5" data-testid="change-plan-item">
                      <div role="group" aria-labelledby={`item-heading-${r.key}`} className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 id={`item-heading-${r.key}`} className="text-sm font-medium text-muted-foreground">
                              {label}
                            </h3>
                            {r.stakeholder ? (
                              <p className="text-xs text-muted-foreground" data-testid="private-action">
                                About the sponsor or someone on the stakeholder map, so it stays out of the change report unless the map is included.
                              </p>
                            ) : null}
                          </div>
                          <div className="flex gap-2">
                            <Button
                              id={`move-up-${r.key}`}
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={n === 0}
                              onClick={() => move(index, -1)}
                              aria-label={`Move up: ${named}`}
                            >
                              Move up
                            </Button>
                            <Button
                              id={`move-down-${r.key}`}
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={n === inStage.length - 1}
                              onClick={() => move(index, 1)}
                              aria-label={`Move down: ${named}`}
                            >
                              Move down
                            </Button>
                            <Button id={`remove-${r.key}`} type="button" variant="outline" size="sm" onClick={() => remove(r.key)} aria-label={`Remove: ${named}`}>
                              Remove
                            </Button>
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-[3fr_1fr]">
                          <div className="space-y-1.5">
                            <Label htmlFor={`title-${r.key}`}>Action</Label>
                            <Input
                              id={`title-${r.key}`}
                              value={r.title}
                              maxLength={CHANGE_PLAN_LIMITS.title}
                              aria-invalid={invalid || undefined}
                              aria-describedby={invalid ? `title-error-${r.key}` : undefined}
                              onChange={(e) => update(r.key, { title: e.target.value })}
                            />
                            {invalid ? (
                              <p id={`title-error-${r.key}`} className="text-sm text-destructive">
                                Give this action a title.
                              </p>
                            ) : null}
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor={`stage-${r.key}`}>Stage</Label>
                            <select id={`stage-${r.key}`} className={selectClass} value={r.stage} onChange={(e) => setStage(r.key, e.target.value as ChangePlanStage)}>
                              {STAGES.map((s) => (
                                <option key={s} value={s}>
                                  {STAGE_WORDS[s]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`detail-${r.key}`}>Details</Label>
                          <Textarea id={`detail-${r.key}`} rows={3} value={r.detail ?? ""} maxLength={CHANGE_PLAN_LIMITS.detail} onChange={(e) => update(r.key, { detail: e.target.value })} />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div className="space-y-1.5">
                            <Label htmlFor={`owner-${r.key}`}>Owner (optional)</Label>
                            <Input
                              id={`owner-${r.key}`}
                              value={r.owner ?? ""}
                              maxLength={CHANGE_PLAN_LIMITS.owner}
                              aria-describedby={`owner-hint-${r.key}`}
                              onChange={(e) => update(r.key, { owner: e.target.value })}
                            />
                            <p id={`owner-hint-${r.key}`} className="text-xs text-muted-foreground">
                              Use a manager&rsquo;s sign-in email so they can see and update it.
                            </p>
                          </div>
                          <PlanTrackingFields
                            id={r.key}
                            due={r.due ?? ""}
                            status={r.status}
                            onDue={(due) => update(r.key, { due })}
                            onStatus={(status) => update(r.key, { status, statusChanged: true })}
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
            <Button id={`add-${stage}`} type="button" variant="outline" size="sm" onClick={() => add(stage)} disabled={full} aria-describedby={full ? "plan-full" : undefined}>
              Add an action to {STAGE_WORDS[stage]}
            </Button>
          </section>
        );
      })}
      {full ? (
        <p id="plan-full" className="text-sm text-muted-foreground">
          A plan can have up to {MAX_CHANGE_ITEMS} actions. Remove one to add another.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3 border-t pt-6">
        <Button type="button" onClick={save} busy={pending}>
          {pending && !drafting ? "Working…" : "Save plan"}
        </Button>
        {aiEnabled ? (
          <Button type="button" variant="outline" onClick={draftWithAi} busy={pending}>
            {drafting ? "Drafting…" : "Draft with AI"}
          </Button>
        ) : null}
        {saved && !confirming ? (
          <Button id="reset-start" type="button" variant="ghost" onClick={() => setConfirming(true)} busy={pending}>
            Start over from a fresh draft
          </Button>
        ) : null}
        {confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span id="reset-question" className="font-medium">
              Delete your saved plan and its statuses, and start again from a fresh draft? Changes you haven&rsquo;t saved are lost too.
            </span>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-describedby="reset-question"
              onClick={reset}
              busy={pending}
            >
              Delete and start over
            </Button>
            <Button id="reset-keep" type="button" variant="ghost" size="sm" aria-describedby="reset-question" onClick={() => setConfirming(false)}>
              Keep my plan
            </Button>
          </span>
        ) : null}
        {dirty ? <span className="text-sm text-muted-foreground">Unsaved changes</span> : null}
      </div>
      <p role="status" data-testid="change-plan-status" className={status.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {status.text}
      </p>
    </div>
  );
}
