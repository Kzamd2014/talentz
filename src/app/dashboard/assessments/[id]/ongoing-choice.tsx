"use client";

import { useRef, useState } from "react";
import { ONGOING_LINK_DAYS } from "@/lib/survey/ongoing";
import { setOngoingAction } from "./ongoing-actions";

const CHOICES = [
  { on: false, title: "Ask everyone once", text: "Send it to a team or the whole organization, collect answers for a few weeks, then close it." },
  { on: true, title: "Keep it open as people come and go", text: "For new joiners or leavers. Add each person when their time comes." },
];

const LIMITS = `New answers join the results only in batches of 5 or more, after the calendar quarter they were given in has ended. There are no groups, access codes, AI comment themes or manual reminders, because with a few people at a time those could give someone away. Each link works for ${ONGOING_LINK_DAYS} days.`;

/** On a draft: a survey sent once, or one that stays open. Fixed when it opens. */
export function OngoingChoice({ assessmentId, ongoing }: { assessmentId: string; ongoing: boolean }) {
  const [shown, setShown] = useState(ongoing);
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState("");
  // Arrow keys can choose again before the last choice is saved: save in order, and report only the last.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(0);
  const saved = useRef(ongoing);
  const choose = (on: boolean) => {
    const mine = ++latest.current;
    setShown(on);
    setError(undefined);
    setStatus("Saving…");
    queue.current = queue.current.then(async () => {
      const result = await setOngoingAction(assessmentId, on).catch(() => ({ error: "That couldn't be saved. Check your connection and try again." }));
      if (!result.error) saved.current = on;
      if (mine !== latest.current) return;
      setError(result.error);
      setStatus(result.error ? "" : "Saved.");
      if (result.error) setShown(saved.current);
    });
  };
  return (
    <fieldset className="space-y-3 rounded-xl border bg-card p-5 shadow-sm" aria-describedby={error ? "ongoing-error" : undefined}>
      <legend className="float-left mb-3 w-full font-serif text-xl font-semibold">How it runs</legend>
      <div className="clear-both space-y-3">
        {CHOICES.map((c) => (
          <label key={String(c.on)} className="flex cursor-pointer gap-3 text-sm">
            <input
              type="radio"
              name="ongoing"
              checked={shown === c.on}
              aria-labelledby={`ongoing-${c.on}-title`}
              aria-describedby={`ongoing-${c.on}-text`}
              onChange={() => choose(c.on)}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span className="max-w-2xl space-y-1">
              <span id={`ongoing-${c.on}-title`} className="block font-medium">
                {c.title}
              </span>
              <span id={`ongoing-${c.on}-text`} className="block text-muted-foreground">
                {c.text}
              </span>
            </span>
          </label>
        ))}
        {shown ? <p className="max-w-2xl text-sm text-muted-foreground" data-testid="ongoing-limits">{LIMITS}</p> : null}
        <p className="text-sm text-muted-foreground">This can&apos;t be changed once the survey is open.</p>
        <p role="status" className="text-sm empty:hidden" data-testid="ongoing-saved">
          {status}
        </p>
        {error ? (
          <p id="ongoing-error" role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </fieldset>
  );
}
