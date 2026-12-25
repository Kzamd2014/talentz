"use client";

import Link from "next/link";
import { useActionState, useRef, useState, useTransition } from "react";
import { described, FieldError, selectClass, Status, useFormFocus } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, addMonths } from "@/lib/dev-plans/check-ins";
import { longDay, OPEN_DAYS, OPEN_DAYS_TEXT, REPEAT_MONTHS, REPEAT_TEXT, type ScheduleInput } from "@/lib/survey/schedule";
import { saveScheduleAction, type ScheduleState, stopScheduleAction } from "./schedule-actions";

type Props = {
  assessmentId: string;
  draft: boolean;
  /** Made from an earlier round: stopping removes the list copied from it. */
  laterRound: boolean;
  /** This round's own schedule, when it opens by itself. */
  current: ScheduleInput | null;
  /** The round after this one, if it has been made. */
  next: { id: string; round: number; status: string; opensOn: string | null } | null;
  /** Today (UTC), yyyy-mm-dd. */
  today: string;
  demo: boolean;
};

const OFFLINE = "That couldn't be saved. Check your connection and try again.";

/** Repeat a survey every 1, 3 or 6 months, with each round opening by itself. */
export function SchedulePanel({ assessmentId, draft, laterRound, current, next, today, demo }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [stopping, startStop] = useTransition();
  const [stopError, setStopError] = useState<string>();
  const [message, setMessage] = useState("");
  // The form or button that was used is gone, so focus goes to the heading.
  const done = (text: string) => {
    setEditing(false);
    setConfirming(false);
    setMessage(text);
    heading.current?.focus();
  };
  const edit = () => {
    setMessage("");
    setEditing(true);
  };
  const waiting = !draft && next;
  return (
    <section aria-labelledby="schedule-heading" className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
      <h2 id="schedule-heading" ref={heading} tabIndex={-1} className="font-semibold focus-visible:outline-2 focus-visible:outline-ring">
        Repeat this survey
      </h2>
      {waiting ? (
        <p className="max-w-2xl text-sm text-muted-foreground" data-testid="schedule-next">
          {next.status === "draft" && next.opensOn ? `Round ${next.round} opens by itself on ${longDay(next.opensOn)}. ` : `Round ${next.round} has been made. `}
          <Link href={`/dashboard/assessments/${next.id}`} className="text-foreground underline underline-offset-4">
            Go to round {next.round}
          </Link>
          {next.status === "draft" && next.opensOn ? " to add or check its people, change the day or stop repeating." : " to repeat it from there."}
        </p>
      ) : current && !editing ? (
        <>
          <p className="max-w-2xl text-sm" data-testid="schedule-summary">
            {current.opensOn > today
              ? `Opens by itself on ${longDay(current.opensOn)}, for ${OPEN_DAYS_TEXT[current.openDays]}.`
              : `Was due to open on ${longDay(current.opensOn)}. It opens at the next daily check once it has people and questions, for ${OPEN_DAYS_TEXT[current.openDays]}.`}{" "}
            After that: {REPEAT_TEXT[current.everyMonths].toLowerCase()}, {current.samePeople ? "with the same list of people" : "with a new list you add each time"}.
          </p>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Everyone on the list is emailed their private link that day. You get an email a week before, to check the list.
          </p>
          {confirming ? (
            <div className="space-y-3">
              <p id="schedule-stop-note" className="max-w-2xl text-sm">
                {laterRound
                  ? "This round won't open by itself, and its list of people is removed. Its questions stay, as an ordinary draft."
                  : "This round won't open by itself. It stays as an ordinary draft, with its questions and people."}
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  autoFocus
                  aria-describedby="schedule-stop-note"
                  aria-disabled={stopping}
                  onClick={() =>
                    !stopping &&
                    startStop(async () => {
                      const result = await stopScheduleAction(assessmentId).catch(() => ({ error: OFFLINE }));
                      setStopError(result.error);
                      if (!result.error) done("Stopped. This round is now an ordinary draft.");
                    })
                  }
                >
                  {stopping ? "Stopping…" : "Stop repeating"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (stopping) return;
                    setStopError(undefined);
                    setConfirming(false);
                    heading.current?.focus();
                  }}
                >
                  Keep repeating
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={edit}>
                Change
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setMessage("");
                  setConfirming(true);
                }}
              >
                Stop repeating…
              </Button>
            </div>
          )}
          {stopError ? (
            <p role="alert" className="text-sm text-destructive">
              {stopError}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="max-w-2xl text-sm text-muted-foreground">
            {draft
              ? "Let this round open by itself on a day you choose, then repeat with the same questions."
              : "Ask the same questions again every few months. The next round is made now as a draft. Add its people once; it then opens by itself on its day and emails everyone their link."}
          </p>
          {current || editing ? null : (
            <Button variant="outline" onClick={edit}>
              Set up repeating
            </Button>
          )}
          {editing ? (
            <ScheduleForm assessmentId={assessmentId} current={current} draft={draft} today={today} onDone={done} />
          ) : null}
        </>
      )}
      {/* Always here, so a screen reader reads it when it changes. */}
      <p role="status" className="text-sm empty:hidden" data-testid="schedule-message">
        {message}
      </p>
      {demo ? <p className="text-sm text-muted-foreground">The demo sends no email, so rounds don&apos;t open by themselves here.</p> : null}
    </section>
  );
}

function ScheduleForm({
  assessmentId,
  current,
  draft,
  today,
  onDone,
}: {
  assessmentId: string;
  current: ScheduleInput | null;
  draft: boolean;
  today: string;
  /** Close the form: with what happened, or nothing on Cancel. */
  onDone: (message: string) => void;
}) {
  const [state, action, pending] = useActionState<ScheduleState, FormData>(async (previous, form) => {
    const result: ScheduleState = await saveScheduleAction(assessmentId, previous, form).catch(() => ({ error: OFFLINE }));
    if (!result.error && !result.fieldErrors) onDone("Saved.");
    return result;
  }, {});
  // Kept here, so nothing chosen is lost when the server sends an error back.
  const [values, setValues] = useState({
    everyMonths: String(current?.everyMonths ?? 3),
    opensOn: current?.opensOn ?? addMonths(today, 3),
    openDays: String(current?.openDays ?? 14),
    samePeople: current?.samePeople === false ? "no" : "yes",
  });
  const set = (name: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [name]: e.target.value }));
  useFormFocus(state, ["everyMonths", "opensOn", "openDays"], "schedule");
  const errors = state.fieldErrors ?? {};
  return (
    <form action={action} noValidate className="max-w-2xl space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="schedule-everyMonths">How often</Label>
          <select autoFocus id="schedule-everyMonths" name="everyMonths" value={values.everyMonths} onChange={set("everyMonths")} className={selectClass} {...described({ id: "schedule-everyMonths", error: errors.everyMonths })}>
            {REPEAT_MONTHS.map((n) => (
              <option key={n} value={n}>
                {REPEAT_TEXT[n]}
              </option>
            ))}
          </select>
          <FieldError id="schedule-everyMonths" error={errors.everyMonths} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="schedule-opensOn">{draft ? "This round opens on" : "Next round opens on"}</Label>
          <Input type="date" id="schedule-opensOn" name="opensOn" min={addDays(today, 1)} max={addMonths(today, 12)} value={values.opensOn} onChange={set("opensOn")} {...described({ id: "schedule-opensOn", error: errors.opensOn })} />
          <FieldError id="schedule-opensOn" error={errors.opensOn} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="schedule-openDays">Stays open for</Label>
          <select id="schedule-openDays" name="openDays" value={values.openDays} onChange={set("openDays")} className={selectClass} {...described({ id: "schedule-openDays", error: errors.openDays })}>
            {OPEN_DAYS.map((n) => (
              <option key={n} value={n}>
                {OPEN_DAYS_TEXT[n]}
              </option>
            ))}
          </select>
          <FieldError id="schedule-openDays" error={errors.openDays} />
        </div>
      </div>
      <fieldset className="space-y-2 text-sm">
        <legend className="mb-2 font-medium">{draft ? "Who to ask in later rounds" : "Who to ask after that"}</legend>
        <label className="flex gap-3">
          <input type="radio" name="samePeople" value="yes" checked={values.samePeople === "yes"} onChange={set("samePeople")} className="mt-0.5 size-4 shrink-0 accent-primary" />
          <span>
            The same list of people. You can edit it before each round, and the survey page tells people their address is kept for the next one.
          </span>
        </label>
        <label className="flex gap-3">
          <input type="radio" name="samePeople" value="no" checked={values.samePeople === "no"} onChange={set("samePeople")} className="mt-0.5 size-4 shrink-0 accent-primary" />
          <span>A new list each time. A round waits until you add people.</span>
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="outline" onClick={() => !pending && onDone("")}>
          Cancel
        </Button>
      </div>
      <Status id="schedule-status" error={state.error} />
    </form>
  );
}
