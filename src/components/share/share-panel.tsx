"use client";

import { type ReactNode, useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { described, FieldError, Status, selectClass } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_SHARE_DAYS, MAX_LABEL, SHARE_DAYS } from "@/lib/data/share-limits";
import { cn } from "@/lib/utils";

export type ShareState = { error?: string; labelError?: string; url?: string; label?: string; expiresAt?: string; made?: number };

export type ShareRow = {
  id: string;
  label: string;
  expiresAt: string;
  turnedOffAt: string | null;
  lastOpenedAt: string | null;
  /** What the link shows, in words, where links differ (impact links). */
  shows?: string;
  /** Times opened, where it is counted (impact links). */
  views?: number;
};

type Props = {
  /** Makes a link from the form (label, days). */
  create: (previous: ShareState, formData: FormData) => Promise<ShareState>;
  /** Turns one link off for good. */
  turnOff: (shareId: string) => Promise<{ ok: boolean }>;
  /** What the link shows and doesn't, in plain words. */
  intro: ReactNode;
  /** The table's name, e.g. "Share links for this report". */
  listName: string;
  shares: ShareRow[];
  now: string;
  /** False when there is nothing to share yet: the list shows, with `cantCreate` in place of the form. */
  canCreate?: boolean;
  cantCreate?: ReactNode;
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" });

/** Make, copy and turn off read-only links for leaders. */
export function SharePanel({ create, turnOff, intro, listName, shares, now, canCreate = true, cantCreate }: Props) {
  const [state, formAction, pending] = useActionState<ShareState, FormData>(create, {});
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
        <div className="max-w-3xl text-sm text-muted-foreground">{intro}</div>
      </div>

      {canCreate ? (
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
      ) : (
        <p className="max-w-3xl text-sm">{cantCreate}</p>
      )}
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

      {shares.length ? <ShareList turnOff={turnOff} listName={listName} shares={shares} now={now} /> : null}
    </section>
  );
}

function ShareList({ turnOff: turnOffLink, listName, shares, now }: Pick<Props, "turnOff" | "listName" | "shares" | "now">) {
  const [busy, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const statusId = useId();
  const nowMs = new Date(now).getTime();
  const showsCol = shares.some((s) => s.shows !== undefined);
  const viewsCol = shares.some((s) => s.views !== undefined);

  // Move focus once the message is on screen, so it is read out.
  useEffect(() => {
    if (message.n > 0) document.getElementById(statusId)?.focus();
  }, [message, statusId]);

  const turnOff = (s: ShareRow) =>
    startTransition(async () => {
      const { ok } = await turnOffLink(s.id);
      setMessage((m) => ({
        text: ok ? `The link for ${s.label} is turned off.` : `The link for ${s.label} was already off.`,
        n: m.n + 1,
      }));
    });

  return (
    <div className="space-y-2">
      <div
        className="overflow-x-auto rounded-xl border bg-card shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        tabIndex={0}
        role="region"
        aria-label={listName}
      >
        <table className="w-full text-sm" data-testid="share-list">
          <caption className="sr-only">{listName}</caption>
          <thead>
            <tr className="border-b bg-secondary/60 text-left">
              <th scope="col" className="px-4 py-2 font-medium">
                For
              </th>
              {showsCol ? (
                <th scope="col" className="px-4 py-2 font-medium">
                  Shows
                </th>
              ) : null}
              <th scope="col" className="px-4 py-2 font-medium">
                Status
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Last opened
              </th>
              {viewsCol ? (
                <th scope="col" className="px-4 py-2 text-right font-medium">
                  Visits
                </th>
              ) : null}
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
                  {showsCol ? <td className="px-4 py-2">{s.shows}</td> : null}
                  <td className="px-4 py-2">
                    {off
                      ? `Turned off ${day(s.turnedOffAt!)}`
                      : expired
                        ? `Expired ${day(s.expiresAt)}`
                        : `Works until ${day(s.expiresAt)}`}
                  </td>
                  <td className="px-4 py-2">{s.lastOpenedAt ? day(s.lastOpenedAt) : "Not yet"}</td>
                  {viewsCol ? <td className="px-4 py-2 text-right tabular-nums">{s.views ?? 0}</td> : null}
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
