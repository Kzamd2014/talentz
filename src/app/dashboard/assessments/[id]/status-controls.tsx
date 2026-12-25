"use client";

import { useState, useTransition } from "react";
import { AddToCalendar } from "@/components/calendar/add-to-calendar";
import { useMounted } from "@/components/report/use-mounted";
import { Button } from "@/components/ui/button";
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
}: {
  assessmentId: string;
  status: "draft" | "open" | "closed";
  closeAt: string | null;
}) {
  // The link holds this browser's time zone, which the server can't know.
  const mounted = useMounted();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [day, setDay] = useState(closeAt ? localDay(closeAt) : "");

  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const result = await fn();
      setError(result.error);
    });

  return (
    <section aria-labelledby="status-heading" className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <h2 id="status-heading" className="text-xl font-semibold">
        Status
      </h2>
      <p className="text-sm" data-testid="status-text">{STATUS_TEXT[status]}</p>

      <div className="flex flex-wrap gap-3">
        {status === "draft" ? (
          <Button disabled={pending} onClick={() => run(() => changeStatusAction(assessmentId, "open", Intl.DateTimeFormat().resolvedOptions().timeZone))}>
            Open for answers
          </Button>
        ) : null}
        {status === "open" ? (
          <Button variant="outline" disabled={pending} onClick={() => run(() => changeStatusAction(assessmentId, "close", Intl.DateTimeFormat().resolvedOptions().timeZone))}>
            Close now
          </Button>
        ) : null}
        {status === "closed" ? (
          <Button variant="outline" disabled={pending} onClick={() => run(() => changeStatusAction(assessmentId, "reopen", Intl.DateTimeFormat().resolvedOptions().timeZone))}>
            Reopen
          </Button>
        ) : null}
      </div>
      {status === "draft" ? (
        <p className="text-sm text-muted-foreground">Once it is open, the questions can&apos;t be changed.</p>
      ) : null}

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          // Close at the end of the chosen day, in this browser's time zone.
          // Read from the field itself: a date picked while the page was still loading isn't in `day`.
          const chosen = String(new FormData(e.currentTarget).get("closeDate") ?? "");
          setDay(chosen);
          const iso = chosen ? new Date(`${chosen}T23:59:59`).toISOString() : "";
          run(() => setCloseDateAction(assessmentId, iso));
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="close-date">Close date (optional)</Label>
          <Input
            id="close-date"
            name="closeDate"
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="w-auto"
            // The date is shown in this browser's time zone, which the server can't know.
            suppressHydrationWarning
          />
        </div>
        <Button type="submit" variant="outline" disabled={pending}>
          Save close date
        </Button>
        {closeAt ? (
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setDay("");
              run(() => setCloseDateAction(assessmentId, ""));
            }}
          >
            Remove close date
          </Button>
        ) : null}
      </form>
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

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
