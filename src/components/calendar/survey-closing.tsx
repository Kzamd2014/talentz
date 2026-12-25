"use client";

import { useMounted } from "@/components/report/use-mounted";
import { AddToCalendar } from "./add-to-calendar";

const two = (n: number) => String(n).padStart(2, "0");

/**
 * When a survey closes, in the reader's own time zone, with a calendar
 * button. Only the browser knows that time zone, so this waits for it. The
 * button's address holds the day and time, never the reader's private link.
 */
export function SurveyClosing({ closeAt }: { closeAt: string }) {
  const mounted = useMounted();
  if (!mounted) return <div className="min-h-24 sm:min-h-11" />;
  const d = new Date(closeAt);
  const on = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const at = `${two(d.getHours())}:${two(d.getMinutes())}`;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="survey-closing">
      <p>
        This survey closes on{" "}
        <time dateTime={closeAt} className="font-medium">
          {d.toLocaleString("en", { dateStyle: "full", timeStyle: "short", hourCycle: "h23" })}
        </time>{" "}
        (your local time).
      </p>
      <AddToCalendar href={`/calendar/survey-closes.ics?on=${on}&at=${at}`} label="Add closing date to calendar" mayChange />
    </div>
  );
}
