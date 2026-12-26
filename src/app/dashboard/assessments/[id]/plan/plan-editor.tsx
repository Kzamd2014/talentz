"use client";

import { useWarnUnsaved } from "@/lib/use-warn-unsaved";
import { useRef, useState, useTransition } from "react";
import { newActionId, PlanTrackingFields } from "@/components/plan-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionStatus } from "@/lib/dev-plans/validate";
import { withIds, type PlanProgress } from "@/lib/plan/progress";
import { focusFirst } from "@/lib/list-focus";
import { OFFLINE, OFFLINE_KEPT, orOffline } from "@/lib/or-offline";
import { LIMITS, MAX_ITEMS, type PlanItem } from "@/lib/plan/draft";
import { draftAiPlanAction, resetPlanAction, savePlanAction } from "./actions";

/** `status` is sent only once it is changed here, so a status set elsewhere meanwhile isn't overwritten. */
type Row = PlanItem & { key: number; status: ActionStatus; statusChanged?: boolean };

export function PlanEditor({
  assessmentId,
  initial,
  progress = {},
  saved,
  aiEnabled = false,
}: {
  assessmentId: string;
  initial: PlanItem[];
  progress?: PlanProgress;
  saved: boolean;
  aiEnabled?: boolean;
}) {
  const nextKey = useRef(initial.length);
  const [rows, setRows] = useState<Row[]>(withIds(initial).map((item, key) => ({ ...item, key, status: progress[item.id]?.status ?? "not_started" })));
  const [status, setStatus] = useState<{ kind: "idle" | "ok" | "error"; text: string }>({ kind: "idle", text: "" });
  const [dirty, setDirty] = useState(false);
  const agreeToLeave = useWarnUnsaved(dirty);
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [fromAi, setFromAi] = useState(false);

  const change = (next: Row[]) => {
    setRows(next);
    setDirty(true);
    setStatus({ kind: "idle", text: "" });
  };
  const update = (key: number, patch: Partial<Row>) => change(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    change(next);
    // Stay on the button that was pressed, or on its opposite at the end of the list, where it is switched off.
    const { key } = next[index + by];
    focusFirst(...(by < 0 ? ["up", "down"] : ["down", "up"]).map((way) => `move-${way}-${key}`));
  };
  const remove = (index: number) => {
    const neighbour = rows[index + 1] ?? rows[index - 1];
    change(rows.filter((_, i) => i !== index));
    setStatus({ kind: "idle", text: `Priority ${index + 1} removed. Save the plan to keep the change.` });
    focusFirst(...(neighbour ? [`title-${neighbour.key}`] : []), "add-priority");
  };
  const add = () => {
    const key = nextKey.current++;
    change([...rows, { key, id: newActionId(key), title: "", status: "not_started" }]);
    requestAnimationFrame(() => document.getElementById(`title-${key}`)?.focus());
  };

  const save = () => {
    // Replace the last message, so the same one is announced again if this save fails too.
    setStatus({ kind: "idle", text: "Saving…" });
    const sent = new Map(rows.map((r) => [r.id, r.status]));
    start(async () => {
      const result = await orOffline(
        savePlanAction(
          assessmentId,
          { items: rows.map((r) => ({ id: r.id, title: r.title, detail: r.detail, owner: r.owner, due: r.due, ...(r.statusChanged ? { status: r.status } : {}) })) },
          fromAi,
        ),
        { error: OFFLINE_KEPT },
      );
      if (result.ok) {
        setDirty(false);
        setRows((now) => now.map((r) => ({ ...r, statusChanged: r.statusChanged && sent.get(r.id) !== r.status })));
        setStatus({ kind: "ok", text: "Plan saved. It now appears at the end of the report, and you can download it for Asana or Jira below." });
      } else setStatus({ kind: "error", text: result.error ?? "The plan couldn't be saved." });
    });
  };

  const draftWithAi = () =>
    start(async () => {
      setStatus({ kind: "idle", text: "" });
      const result = await orOffline(draftAiPlanAction(assessmentId), { error: OFFLINE });
      if (result.items) {
        change(
          result.items.map((item) => {
            const key = nextKey.current++;
            return { ...item, key, id: newActionId(key), status: "not_started" as const };
          }),
        );
        setFromAi(true);
        setStatus({ kind: "ok", text: "Drafted with AI. Check and edit it, then save. Nothing is saved until you do." });
      } else setStatus({ kind: "error", text: result.error ?? "The AI draft didn't work." });
    });

  const reset = () =>
    start(async () => {
      const result = await orOffline(resetPlanAction(assessmentId), { error: OFFLINE });
      if (result.ok) {
        agreeToLeave();
        window.location.reload();
      } else setStatus({ kind: "error", text: result.error ?? "Couldn't start over." });
    });

  return (
    <div className="space-y-4">
      {rows.length === 0 ? (
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">No priorities yet. Add one below.</p>
      ) : null}
      <ol className="space-y-4" aria-label="Priorities">
        {rows.map((r, i) => (
          <li key={r.key} className="rounded-xl border bg-card p-4 shadow-sm sm:p-5" data-testid="plan-item">
            <div role="group" aria-labelledby={`item-heading-${r.key}`} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span id={`item-heading-${r.key}`} className="text-sm font-medium text-muted-foreground">Priority {i + 1}</span>
              <div className="flex gap-2">
                <Button
                  id={`move-up-${r.key}`}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                  aria-label={`Move priority ${i + 1} up`}
                >
                  Up
                </Button>
                <Button
                  id={`move-down-${r.key}`}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label={`Move priority ${i + 1} down`}
                >
                  Down
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => remove(i)}
                  aria-label={`Remove priority ${i + 1}`}
                >
                  Remove
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`title-${r.key}`}>Priority</Label>
              <Input
                id={`title-${r.key}`}
                value={r.title}
                maxLength={LIMITS.title}
                onChange={(e) => update(r.key, { title: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`detail-${r.key}`}>Details</Label>
              <Textarea
                id={`detail-${r.key}`}
                rows={3}
                value={r.detail ?? ""}
                maxLength={LIMITS.detail}
                onChange={(e) => update(r.key, { detail: e.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor={`owner-${r.key}`}>Who (optional)</Label>
                <Input
                  id={`owner-${r.key}`}
                  value={r.owner ?? ""}
                  maxLength={LIMITS.owner}
                  onChange={(e) => update(r.key, { owner: e.target.value })}
                />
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
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-3">
        <Button id="add-priority" type="button" variant="outline" onClick={add} disabled={rows.length >= MAX_ITEMS}>
          Add a priority
        </Button>
        <Button type="button" onClick={save} busy={pending}>
          {pending ? "Working…" : "Save plan"}
        </Button>
        {aiEnabled ? (
          <Button type="button" variant="outline" onClick={draftWithAi} busy={pending}>
            Draft with AI
          </Button>
        ) : null}
        {saved && !confirming ? (
          <Button type="button" id="plan-reset" variant="ghost" onClick={() => {
            setConfirming(true);
            focusFirst("plan-reset-keep");
          }} busy={pending}>
            Start over from the suggestions
          </Button>
        ) : null}
        {confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span id="plan-reset-question">This deletes your saved plan and the status of its priorities.</span>
            <Button type="button" variant="destructive" size="sm" onClick={reset} busy={pending}>
              Delete and start over
            </Button>
            <Button type="button" id="plan-reset-keep" busy={pending} variant="ghost" size="sm" aria-describedby="plan-reset-question" onClick={() => {
              setConfirming(false);
              focusFirst("plan-reset");
            }}>
              Keep my plan
            </Button>
          </span>
        ) : null}
        {dirty ? <span className="text-sm text-muted-foreground">Unsaved changes</span> : null}
      </div>
      <p
        role="status"
        aria-live="polite"
        data-testid="plan-status"
        className={status.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
      >
        {status.text}
      </p>
    </div>
  );
}
