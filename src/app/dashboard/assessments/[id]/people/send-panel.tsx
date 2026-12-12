"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { copyLinksAction, sendInvitationsAction, sendRemindersAction, type SendState } from "../invite-actions";

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const csvCell = (value: string) => `"${value.replace(/"/g, '""')}"`;

export function SendPanel({
  assessmentId,
  accepting,
  status,
  unsent,
  sent,
  responses,
}: {
  assessmentId: string;
  accepting: boolean;
  status: "draft" | "open" | "closed";
  unsent: number;
  sent: number;
  responses: number;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SendState>({});
  const run = (fn: () => Promise<SendState>) => start(async () => setResult(await fn()));

  const downloadLinks = () => {
    const rows = ["email,link", ...(result.links ?? []).map((l) => `${csvCell(l.email)},${csvCell(l.url)}`)];
    const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "talentz-links.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!accepting) {
    return (
      <p className="rounded-xl border bg-card p-5 shadow-sm text-sm">
        {status === "draft"
          ? "You can add people now. Open the assessment on the Overview tab to send their links."
          : "This assessment is closed, so no links can be sent. Reopen it on the Overview tab to send more."}
      </p>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
      <p className="text-sm">
        {unsent === 0
          ? "Everyone on the list has been sent a link."
          : `${unsent} ${unsent === 1 ? "person hasn't" : "people haven't"} been sent a link yet.`}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button disabled={pending || unsent === 0} onClick={() => run(() => sendInvitationsAction(assessmentId, timeZone()))}>
          Email links to {unsent === 1 ? "1 person" : `${unsent} people`}
        </Button>
        <Button variant="outline" disabled={pending || unsent === 0} onClick={() => run(() => copyLinksAction(assessmentId))}>
          Get links to send yourself
        </Button>
        <Button
          variant="outline"
          disabled={pending || sent === 0 || sent <= responses}
          onClick={() => run(() => sendRemindersAction(assessmentId, timeZone()))}
        >
          Remind people who haven&apos;t answered
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Reminders go only to people who haven&apos;t answered, with a fresh link. Talentz never tells you who they are.
      </p>

      <div aria-live="polite" className="space-y-3 text-sm">
        {result.error ? (
          <p role="alert" className="text-destructive">
            {result.error}
          </p>
        ) : null}
        {result.sent !== undefined ? (
          <p data-testid="send-summary">
            {result.reminder
              ? `Reminder sent to ${result.sent} ${result.sent === 1 ? "person" : "people"}.`
              : `Sent ${result.sent} ${result.sent === 1 ? "invitation" : "invitations"}.`}
            {result.failed ? ` ${result.failed} could not be sent; check your email settings and try again later.` : ""}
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
