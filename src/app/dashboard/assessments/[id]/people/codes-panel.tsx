"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { copyText } from "@/lib/copy-text";
import { focusFirst } from "@/lib/list-focus";
import { addCodesAction, type CodesState, replaceCodesAction, withdrawCodesAction } from "../code-actions";
import { CodeSheetPrint, printCodeSheet } from "./code-sheet";

/**
 * Access codes for people without email. The new codes are shown once, here,
 * and never again: Talentz keeps only their hashes. Counts only, never which
 * code was used.
 */
export function CodesPanel({
  assessmentId,
  codes,
  used,
  entryUrl,
  canAdd,
}: {
  assessmentId: string;
  codes: number;
  used: number;
  /** The short web address where people type their code. */
  entryUrl: string;
  canAdd: boolean;
}) {
  const [state, formAction, pending] = useActionState<CodesState, FormData>(addCodesAction.bind(null, assessmentId), {});
  const [withdrawing, startWithdraw] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [withdrawn, setWithdrawn] = useState<CodesState | null>(null);
  // A replacement sheet, when one was made after the last batch.
  const [replaced, setReplaced] = useState<CodesState | null>(null);
  const [replacing, startReplace] = useTransition();
  const [confirmingReplace, setConfirmingReplace] = useState(false);
  const sheet = replaced?.sheet ?? state.sheet;
  const newCodes = sheet?.cards.map((c) => c.code);
  const [copiedFor, setCopiedFor] = useState<unknown>(null);
  const [copyFailedFor, setCopyFailedFor] = useState<unknown>(null);
  const copyFailed = copyFailedFor !== null && copyFailedFor === sheet;
  const byHand = useRef<HTMLTextAreaElement>(null);
  const copied = copiedFor !== null && copiedFor === sheet;
  const shown = useRef<HTMLDivElement>(null);
  const unused = codes - used;

  useEffect(() => {
    if (sheet) shown.current?.focus();
  }, [sheet]);
  // The buttons that were used may be gone with the codes, so go to what happened.
  useEffect(() => {
    if (withdrawn) focusFirst("codes-withdrawn");
  }, [withdrawn]);
  useEffect(() => {
    if (replaced?.error) focusFirst("codes-replace");
  }, [replaced]);

  return (
    <div className="space-y-4" data-testid="codes-panel">
      <p className="max-w-2xl text-sm text-muted-foreground">
        For people without email: each code works once, like a private link. Print or copy the codes, cut them into
        cards and hand them out at random. Talentz never knows who got which code. People type theirs at{" "}
        <span className="font-medium text-foreground">{entryUrl}</span>.
      </p>
      <p className="text-sm" data-testid="code-counts">
        {codes === 0 ? "No codes yet." : `${codes} ${codes === 1 ? "code" : "codes"}, ${used} used.`}
      </p>

      {sheet && newCodes ? (
        <div
          ref={shown}
          tabIndex={-1}
          className="space-y-3 rounded-lg border border-brass/40 bg-brass/5 p-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          role="group"
          aria-labelledby="new-codes-heading"
          data-testid="new-codes"
        >
          <p id="new-codes-heading" className="text-sm font-medium">
            {newCodes.length} new {newCodes.length === 1 ? "code" : "codes"}. Print them now: they won&apos;t be shown
            again. If the sheet is lost, make a new one below.
          </p>
          <ul className="grid grid-cols-2 gap-2 font-mono text-sm sm:grid-cols-4" aria-label="New access codes">
            {newCodes.map((c) => (
              <li key={c} className="rounded border bg-card px-2 py-1 text-center">
                {c}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={printCodeSheet}>
              Print code cards
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                const ok = await copyText(newCodes.join("\n"));
                setCopiedFor(ok ? sheet : null);
                setCopyFailedFor(ok ? null : sheet);
                if (!ok) setTimeout(() => byHand.current?.select());
              }}
            >
              {copied ? "Copied" : "Copy all codes"}
            </Button>
          </div>
          <p role="status" className="min-h-5 text-sm">
            {copied ? "Codes copied." : copyFailed ? "Couldn't copy by itself. The codes are selected below: press Ctrl+C (Cmd+C on a Mac)." : ""}
          </p>
          {copyFailed ? <Textarea ref={byHand} readOnly aria-label="Codes to copy" value={newCodes.join("\n")} className="max-h-40 max-w-xs font-mono" /> : null}
          <p className="text-xs text-muted-foreground">
            Ten cards to a page, A4 or Letter, each with a QR code that opens the survey. Cut along the dashed lines.
          </p>
          <CodeSheetPrint sheet={sheet} />
        </div>
      ) : null}
      {replaced?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {replaced.error}
        </p>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}

      {canAdd ? (
        <form action={formAction} className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="code-count">How many codes</Label>
            <Input id="code-count" name="count" type="number" min={1} max={200} defaultValue={20} className="w-28" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="code-group">Group (optional)</Label>
            <Input id="code-group" name="group" maxLength={80} className="w-48" aria-describedby="code-group-hint" />
          </div>
          <Button type="submit" busy={pending}>
            {pending ? "Making codes…" : "Add codes"}
          </Button>
          <p id="code-group-hint" className="basis-full text-xs text-muted-foreground">
            Give every code in a batch the same group, such as a site or shift, to see results for that group once 5 or
            more of its people answer.
          </p>
        </form>
      ) : null}

      {unused > 0 ? (
        <div className="space-y-2">
          {confirming ? (
            <div className="flex flex-wrap items-center gap-3" role="group" aria-label="Withdraw unused codes">
              <p id="codes-question" className="text-sm">
                Withdraw {unused} unused {unused === 1 ? "code" : "codes"}? They stop working at once.
              </p>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                busy={withdrawing}
                onClick={() =>
                  startWithdraw(async () => {
                    setWithdrawn(await withdrawCodesAction(assessmentId));
                    setConfirming(false);
                  })
                }
              >
                {withdrawing ? "Withdrawing…" : "Withdraw"}
              </Button>
              <Button type="button" id="codes-cancel" busy={withdrawing} variant="ghost" size="sm" aria-describedby="codes-question" onClick={() => {
                setConfirming(false);
                focusFirst("codes-withdraw");
              }}>
                Cancel
              </Button>
            </div>
          ) : confirmingReplace ? (
            <div className="flex flex-wrap items-center gap-3" role="group" aria-label="New sheet for unused codes">
              <p id="codes-question" className="text-sm">
                Make a new sheet? The {unused} unused {unused === 1 ? "code stops" : "codes stop"} working and the same
                number of new ones are made.
              </p>
              <Button
                type="button"
                size="sm"
                busy={replacing}
                onClick={() =>
                  startReplace(async () => {
                    setReplaced(await replaceCodesAction(assessmentId));
                    setConfirmingReplace(false);
                  })
                }
              >
                {replacing ? "Making a new sheet…" : "Make a new sheet"}
              </Button>
              <Button type="button" id="codes-cancel" busy={replacing} variant="ghost" size="sm" aria-describedby="codes-question" onClick={() => {
                setConfirmingReplace(false);
                focusFirst("codes-replace");
              }}>
                Cancel
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {canAdd ? (
                <Button type="button" id="codes-replace" variant="outline" size="sm" onClick={() => {
                  setConfirmingReplace(true);
                  focusFirst("codes-cancel");
                }}>
                  Lost the sheet? Make a new one
                </Button>
              ) : null}
              <Button type="button" id="codes-withdraw" variant="outline" size="sm" onClick={() => {
                setConfirming(true);
                focusFirst("codes-cancel");
              }}>
                Withdraw unused codes
              </Button>
            </div>
          )}
        </div>
      ) : null}
      {withdrawn ? (
        <p id="codes-withdrawn" tabIndex={-1} role="status" className="text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" data-testid="codes-withdrawn">
          {withdrawn.error ?? `${withdrawn.withdrawn} ${withdrawn.withdrawn === 1 ? "code" : "codes"} withdrawn.`}
        </p>
      ) : null}
    </div>
  );
}
