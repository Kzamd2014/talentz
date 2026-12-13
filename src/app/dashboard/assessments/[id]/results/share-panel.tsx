"use client";

import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { described, FieldError, Status, selectClass } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_SHARE_DAYS, MAX_LABEL, SHARE_DAYS } from "@/lib/data/share-limits";
import { cn } from "@/lib/utils";
import { createShareAction, type ShareState, turnOffShareAction } from "./share-actions";

export type ShareRow = {
  id: string;
  label: string;
  expiresAt: string;
  turnedOffAt: string | null;
  lastOpenedAt: string | null;
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** Make, copy and turn off read-only report links for leaders. */
export function SharePanel({ assessmentId, shares, now }: { assessmentId: string; shares: ShareRow[]; now: string }) {
  const [state, formAction, pending] = useActionState<ShareState, FormData>(
    createShareAction.bind(null, assessmentId),
    {},
  );
  const ids = useId();
  const linkRef = useRef<HTMLInputElement>(null);
  const handled = useRef<ShareState | null>(null);
  const [copyNote, setCopyNote] = useState<{ for: ShareState; text: string } | null>(null);

  // A new link: put focus on it so it can be copied straight away. Once per result.
  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.url) linkRef.current?.focus();
    else if (state.labelError) document.getElementById(`${ids}-label`)?.focus();
    else if (state.error) document.getElementById(`${ids}-status`)?.focus();
  }, [state, ids]);

  const copy = async () => {
    if (!state.url) return;
    try {
      await navigator.clipboard.writeText(state.url);
      setCopyNote({ for: state, text: "Link copied." });
    } catch {
      linkRef.current?.select();
      setCopyNote({ for: state, text: "Couldn't copy by itself. The link is selected: press Ctrl+C (Cmd+C on a Mac)." });
    }
  };
  const copied = copyNote?.for === state ? copyNote.text : null;
  const labelField = { id: `${ids}-label`, error: state.labelError };

  return (
    <section aria-labelledby={`${ids}-heading`} className="space-y-4 print:hidden" data-testid="share-panel">
      <div className="space-y-1">
        <h2 id={`${ids}-heading`} className="text-xl font-semibold">
          Share with leaders
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Make a read-only link to this report for someone without an account. It shows nothing while fewer than 5
          people have answered, and its figures move on only after every 5 more responses, so no one&apos;s answers can
          be worked out by comparing two visits. It shows comment themes, never the comments themselves, and your
          action plan as you wrote it. Anyone with the link can open it until it expires or you turn it off.
        </p>
      </div>

      <form action={formAction} className="flex flex-wrap items-end gap-4 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
        <div className="min-w-56 flex-1 space-y-2">
          <Label htmlFor={`${ids}-label`}>Who is it for?</Label>
          <Input
            id={`${ids}-label`}
            name="label"
            required
            maxLength={MAX_LABEL}
            placeholder="For example, Leadership team"
            autoComplete="off"
            {...described(labelField)}
          />
          <FieldError {...labelField} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${ids}-days`}>Link works for</Label>
          <select id={`${ids}-days`} name="days" defaultValue={DEFAULT_SHARE_DAYS} className={cn(selectClass, "w-auto")}>
            {SHARE_DAYS.map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </select>
        </div>
        <Button
          type="submit"
          aria-disabled={pending}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          onClick={(e) => pending && e.preventDefault()}
        >
          {pending ? "Making link…" : "Make link"}
        </Button>
      </form>
      <Status
        id={`${ids}-status`}
        error={state.error}
        message={state.url ? (copied ?? `Link made for ${state.label}.`) : undefined}
      />

      {state.url ? (
        <div className="space-y-2 rounded-xl border border-brass/50 bg-card p-4 shadow-sm sm:p-5" data-testid="new-share">
          <Label htmlFor={`${ids}-link`}>Copy this link now. It won&apos;t be shown again.</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              ref={linkRef}
              id={`${ids}-link`}
              readOnly
              value={state.url}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-64 flex-1 font-mono text-xs"
            />
            <Button type="button" variant="outline" onClick={copy}>
              {copied === "Link copied." ? "Copied" : "Copy link"}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">Works until {day(state.expiresAt!)}.</p>
        </div>
      ) : null}

      {shares.length ? <ShareList assessmentId={assessmentId} shares={shares} now={now} /> : null}
    </section>
  );
}

function ShareList({ assessmentId, shares, now }: { assessmentId: string; shares: ShareRow[]; now: string }) {
  const [busy, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const statusId = useId();
  const nowMs = new Date(now).getTime();

  // Move focus once the message is on screen, so it is read out.
  useEffect(() => {
    if (message.n > 0) document.getElementById(statusId)?.focus();
  }, [message, statusId]);

  const turnOff = (s: ShareRow) =>
    startTransition(async () => {
      const { ok } = await turnOffShareAction(assessmentId, s.id);
      setMessage((m) => ({
        text: ok ? `The link for ${s.label} is turned off.` : `The link for ${s.label} was already off.`,
        n: m.n + 1,
      }));
    });

  return (
    <div className="space-y-2">
      <div
        className="overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        tabIndex={0}
        role="region"
        aria-label="Share links for this report"
      >
        <table className="w-full text-sm" data-testid="share-list">
          <caption className="sr-only">Share links for this report</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                For
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Status
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Last opened
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shares.map((s) => {
              const off = s.turnedOffAt !== null;
              const expired = !off && new Date(s.expiresAt).getTime() <= nowMs;
              return (
                <tr key={s.id} className="border-b last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {s.label}
                  </th>
                  <td className="px-4 py-2">
                    {off
                      ? `Turned off ${day(s.turnedOffAt!)}`
                      : expired
                        ? `Expired ${day(s.expiresAt)}`
                        : `Works until ${day(s.expiresAt)}`}
                  </td>
                  <td className="px-4 py-2">{s.lastOpenedAt ? day(s.lastOpenedAt) : "Not yet"}</td>
                  <td className="px-4 py-2 text-right">
                    {off || expired ? null : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-disabled={busy}
                        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                        onClick={() => !busy && turnOff(s)}
                      >
                        Turn off<span className="sr-only"> the link for {s.label}</span>
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Status key={message.n} id={statusId} message={message.text} />
    </div>
  );
}
