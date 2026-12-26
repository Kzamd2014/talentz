"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
import { useKeepPlace } from "@/lib/use-keep-place";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changeStatusAction, setCloseDateAction } from "./invite-actions";

const STATUS_TEXT = {
  draft: "Draft. Nobody can answer yet. Open it when the questions are final.",
  open: "Open. People with a link can answer.",
  closed: "Closed. Links show a \"this survey is closed\" page.",
} as const;

/** yyyy-mm-dd of a date in this browser's time zone. */
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function StatusControls({
  assessmentId,
  status,
  closeAt,
  ongoing = false,
}: {
  assessmentId: string;
  status: "draft" | "open" | "closed";
  closeAt: string | null;
  /** Stays open as people come and go: always has a close date, and closes for good. */
  ongoing?: boolean;
}) {
  // The link holds this browser's time zone, which the server can't know.
  const mounted = useMounted();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [dateError, setDateError] = useState<string>();
  // Closing an ongoing survey can't be undone, so it asks first.
  const [confirming, setConfirming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  // The button pressed goes away when the status changes: move focus to the new status, not the top of the page.
  const shownStatus = useRef(status);
  useEffect(() => {
    if (shownStatus.current !== status) heading.current?.focus();
    shownStatus.current = status;
  }, [status]);
  useEffect(() => {
    if (confirming) confirmButton.current?.focus();
  }, [confirming]);
  const [day, setDay] = useState(closeAt ? localDay(closeAt) : "");

  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const result = await fn();
      setError(result.error);
    });
  // Removing the date removes its button.
  useKeepPlace(pending, "close-date");
  const saveDate = (iso: string) => start(async () => setDateError((await setCloseDateAction(assessmentId, iso)).error));
  const closeNow = () => run(() => changeStatusAction(assessmentId, "close", Intl.DateTimeFormat().resolvedOptions().timeZone));

  return (
    <section aria-labelledby="status-heading" className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <h2 id="status-heading" ref={heading} tabIndex={-1} className="text-xl font-semibold focus:outline-none">
        Status
      </h2>
      <p className="text-sm" role="status" data-testid="status-text">{STATUS_TEXT[status]}</p>

      <div className="flex flex-wrap gap-3">
        {status === "draft" ? (
          <Button busy={pending} onClick={() => run(() => changeStatusAction(assessmentId, "open", Intl.DateTimeFormat().resolvedOptions().timeZone))}>
            Open for answers
          </Button>
        ) : null}
        {status === "open" && !confirming ? (
          <Button
            ref={closeButton}
            variant="outline"
            busy={pending}
            aria-describedby={ongoing ? "ongoing-close-note" : undefined}
            onClick={() => (ongoing ? setConfirming(true) : closeNow())}
          >
            Close now
          </Button>
        ) : null}
        {status === "open" && confirming ? (
          <div role="group" aria-labelledby="close-question" className="space-y-3">
            <p id="close-question" className="text-sm font-medium">
              Close this survey for good? It can&apos;t be reopened.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button ref={confirmButton} busy={pending} aria-describedby="close-question" onClick={closeNow}>
                Close for good
              </Button>
              <Button
                variant="outline"
                busy={pending}
                onClick={() => {
                  setConfirming(false);
                  setTimeout(() => closeButton.current?.focus());
                }}
              >
                Keep it open
              </Button>
            </div>
          </div>
        ) : null}
        {status === "closed" && !ongoing ? (
          <Button variant="outline" busy={pending} onClick={() => run(() => changeStatusAction(assessmentId, "reopen", Intl.DateTimeFormat().resolvedOptions().timeZone))}>
            Reopen
          </Button>
        ) : null}
      </div>
      {status === "draft" ? (
        <p className="text-sm text-muted-foreground">Once it is open, the questions can&apos;t be changed.</p>
      ) : null}
      {ongoing ? (
        <p className="max-w-2xl text-sm text-muted-foreground" id="ongoing-close-note" data-testid="ongoing-close-note">
          {status === "closed"
            ? "An ongoing survey can't be reopened. Run it again to start the next one."
            : `${status === "draft" ? "Without a close date it runs for a year from the day you open it. " : ""}Closing is final. The last answers are added only if there are 5 or more of them; otherwise they are never shown.`}
        </p>
      ) : null}

      {ongoing && status === "closed" ? null : (
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          // Close at the end of the chosen day, in this browser's time zone.
          const iso = day ? new Date(`${day}T23:59:59`).toISOString() : "";
          saveDate(iso);
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="close-date">{ongoing && status === "open" ? "Close date" : "Close date (optional)"}</Label>
          <Input
            id="close-date"
            type="date"
            aria-invalid={dateError ? true : undefined}
            aria-describedby={dateError ? "close-date-error" : undefined}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="w-auto"
            // Until the page is ready, React would empty a date picked early.
            disabled={!mounted}
            // The date is shown in this browser's time zone, which the server can't know.
            suppressHydrationWarning
          />
        </div>
        <Button type="submit" variant="outline" busy={pending} disabled={!mounted}>
          Save close date
        </Button>
        {closeAt && !(ongoing && status === "open") ? (
          <Button
            type="button"
            variant="ghost"
            busy={pending}
            onClick={() => {
              setDay("");
              saveDate("");
            }}
          >
            Remove close date
          </Button>
        ) : null}
      </form>
      )}
      <p className="text-sm text-muted-foreground" suppressHydrationWarning>
        {closeAt ? `Closes at the end of ${new Date(closeAt).toLocaleDateString(undefined, { dateStyle: "full" })}.` : "No close date set."}
      </p>
      {closeAt && status !== "closed" && mounted ? (
        <AddToCalendar
          href={`/dashboard/calendar/survey/${assessmentId}?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`}
          label="Add closing date to calendar"
          mayChange
        />
      ) : null}

      {dateError ? (
        <p id="close-date-error" role="alert" className="text-sm text-destructive">
          {dateError}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
