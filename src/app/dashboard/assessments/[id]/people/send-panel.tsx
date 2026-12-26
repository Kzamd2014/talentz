"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  changeStatusAction,
  copyLinksAction,
  sendInvitationsAction,
  sendRemindersAction,
  type SendState,
} from "../invite-actions";
import { ONGOING_LINK_DAYS } from "@/lib/survey/ongoing";
import { csvCell } from "@/lib/export/csv";
import { useKeepPlace } from "@/lib/use-keep-place";
import { orOffline } from "@/lib/or-offline";

const SEND_CUT_SHORT = "The connection was lost, so sending stopped part way. Reload the page to see who still needs a link.";
const REMIND_CUT_SHORT = "The connection was lost, so sending stopped part way. Some people may not have had a reminder.";
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function SendPanel({
  assessmentId,
  accepting,
  status,
  invited,
  unsent,
  sent,
  responses,
  demo,
  ongoing = false,
}: {
  assessmentId: string;
  accepting: boolean;
  status: "draft" | "open" | "closed";
  invited: number;
  unsent: number;
  sent: number;
  responses: number;
  demo: boolean;
  ongoing?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SendState>({});
  // Opening the survey or sending the last links removes the button that was pressed: go to what is true now.
  useKeepPlace(pending, "send-status");
  const [progress, setProgress] = useState<{ sent: number; of?: number } | null>(null);
  const stop = useRef(false);
  const [stopping, setStopping] = useState(false);
  const run = (fn: () => Promise<SendState>) => start(async () => setResult(await fn()));

  // Each call sends for a few seconds and says how many are left, so a list of
  // thousands never runs into a time limit.
  const sendAll = (reminder: boolean, send: (last?: SendState) => Promise<SendState>) => {
    stop.current = false;
    setStopping(false);
    setResult({});
    setProgress({ sent: 0 });
    start(async () => {
      let sent = 0;
      let failed = 0;
      let last: SendState | undefined;
      do {
        const now = await orOffline(send(last), { error: reminder ? REMIND_CUT_SHORT : SEND_CUT_SHORT });
        sent += now.sent ?? 0;
        // People whose link failed are tried again in the next call, so count only the latest. A reminder is tried once.
        failed = reminder ? failed + (now.failed ?? 0) : (now.failed ?? failed);
        last = now;
        setProgress({ sent, of: sent + failed + (now.left ?? 0) });
      } while (!last.error && last.left && !last.stopped && last.sent && !stop.current);
      setProgress(null);
      setResult({ ...last, reminder, sent: last.error && !sent ? undefined : sent, failed });
      if (last.left && !last.stopped) router.refresh();
    });
  };

  const downloadLinks = () => {
    const rows = ["email,link", ...(result.links ?? []).map((l) => `${csvCell(l.email)},${csvCell(l.url)}`)];
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "talentz-links.csv";
    a.click();
    // Safari starts the download a moment later, and needs the address until then.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  if (status === "draft") {
    return (
      <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
        <p className="text-sm">
          Add people below. When the questions are final, open the assessment here, then send the links. Once it is
          open, the questions can&apos;t change.
        </p>
        <Button
          busy={pending}
          onClick={() =>
            start(async () => {
              const r = await changeStatusAction(assessmentId, "open", Intl.DateTimeFormat().resolvedOptions().timeZone);
              setResult(r.error ? { error: r.error } : {});
            })
          }
        >
          Open for answers
        </Button>
        {result.error ? (
          <p role="alert" className="text-sm text-destructive">
            {result.error}
          </p>
        ) : null}
      </div>
    );
  }

  if (!accepting) {
    return (
      <p className="rounded-xl border bg-card p-5 shadow-sm text-sm">
        This assessment is closed, so no links can be sent.{" "}
        {ongoing ? "Run it again from the Overview tab to start the next one." : "Reopen it on the Overview tab to send more."}
      </p>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <p id="send-status" tabIndex={-1} className="text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {invited === 0
          ? "Nobody is on the list yet. Add people below, then send their links here."
          : unsent === 0
          ? "Everyone on the list has been sent a link."
          : `${unsent.toLocaleString("en")} ${unsent === 1 ? "person hasn't" : "people haven't"} been sent a link yet.`}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button busy={pending} disabled={unsent === 0} onClick={() => sendAll(false, (last) => sendInvitationsAction(assessmentId, timeZone(), Boolean(last)))}>
          {unsent === 0 ? "Email links" : `Email links to ${unsent === 1 ? "1 person" : `${unsent.toLocaleString("en")} people`}`}
        </Button>
        {demo ? (
          <Button variant="outline" busy={pending} disabled={unsent === 0} onClick={() => run(() => copyLinksAction(assessmentId))}>
            Get links to send yourself
          </Button>
        ) : null}
        {ongoing ? null : (
        <Button
          variant="outline"
          busy={pending}
          disabled={sent === 0 || sent <= responses}
          onClick={() => sendAll(true, (last) => sendRemindersAction(assessmentId, timeZone(), last?.next))}
        >
          Remind people who haven&apos;t answered
        </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {ongoing
          ? `Each link works for ${ONGOING_LINK_DAYS} days. You can't send reminders here, because with a few people on the list that would show who has answered.`
          : "Reminders go only to people who haven't answered, with a fresh link. Talentz never tells you who they are."}
      </p>

      <p role="status" className="text-sm">
        {progress ? "Sending. Keep this page open until it finishes. You can stop at any time." : ""}
      </p>
      {progress ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p data-testid="send-progress">
            {progress.of === undefined
              ? "Sending the first few…"
              : `Sent ${progress.sent.toLocaleString("en")} of ${progress.of.toLocaleString("en")} so far.`}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-disabled={stopping || undefined}
            onClick={() => {
              stop.current = true;
              setStopping(true);
            }}
          >
            {stopping ? "Stopping…" : "Stop sending"}
          </Button>
        </div>
      ) : null}
      <div aria-live="polite" className="space-y-3 text-sm">
        {result.error ? (
          <p role="alert" className="text-destructive">
            {result.error}
          </p>
        ) : null}
        {result.sent !== undefined ? (
          <p data-testid="send-summary">
            {result.reminder
              ? `Reminder sent to ${result.sent.toLocaleString("en")} ${result.sent === 1 ? "person" : "people"}.`
              : `Sent ${result.sent.toLocaleString("en")} ${result.sent === 1 ? "invitation" : "invitations"}.`}
            {result.failed ? ` ${result.failed.toLocaleString("en")} could not be sent; check your email settings and try again later.` : ""}
            {result.stopped ? " Sending stopped because emails kept failing. Your email service may be down, or may limit how many you can send in a day." : ""}
            {result.left ? ` ${result.left.toLocaleString("en")} still to go${result.reminder ? "." : "; they show as “Not sent yet” below."}` : ""}
          </p>
        ) : null}
        {result.links ? (
          <div className="space-y-3 rounded-md bg-muted/50 p-3">
            <p className="font-medium">
              Here are {result.links.length} private {result.links.length === 1 ? "link" : "links"}. Copy or download
              them now: they are shown only once.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={downloadLinks}>
              Download as CSV
            </Button>
            <ul className="space-y-1 break-all" data-testid="copied-links">
              {result.links.map((l) => (
                <li key={l.email}>
                  {l.email}: <code>{l.url}</code>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
