"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { type ChannelPreview, previewChannelAction, setChannelRemindersAction } from "../channel-actions";

/** "Also remind in the team channel", with a preview of exactly what will be posted. */
export function ChannelPanel({ assessmentId, on, service, demo = false }: { assessmentId: string; on: boolean; service: string; demo?: boolean }) {
  const [checked, setChecked] = useState(on);
  const [saving, startSave] = useTransition();
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ChannelPreview | null>(null);
  const [loading, startPreview] = useTransition();
  // Controls stay enabled while busy (aria-disabled) so keyboard focus isn't lost; repeat presses are ignored.
  return (
    <div className="space-y-3" data-testid="channel-panel">
      {demo ? (
        <p className="text-sm" data-testid="channel-demo">
          With a Slack or Teams channel set up in Settings, Talentz can also remind people there. The demo posts nothing, but you can
          see the exact messages. They never include a link, an access code or a name.
        </p>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4"
              checked={checked}
              aria-disabled={saving || undefined}
              aria-describedby="channel-reminders-hint"
              onChange={(e) => {
                if (saving) return;
                const next = e.target.checked;
                setChecked(next);
                setError("");
                startSave(async () => {
                  const r = await setChannelRemindersAction(assessmentId, next);
                  if (r.error) {
                    setChecked(!next);
                    setError(r.error);
                  }
                });
              }}
            />
            <span>Also remind in the team channel</span>
          </label>
          <p id="channel-reminders-hint" className="text-xs text-muted-foreground">
            Posts in {service} when the survey opens, with each reminder, and the day before it closes. They never include a
            link, an access code or a name. People still use the link in their email or the code on their card.
          </p>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-disabled={loading || undefined}
        onClick={() => {
          if (loading) return;
          startPreview(async () => setPreview(await previewChannelAction(assessmentId, Intl.DateTimeFormat().resolvedOptions().timeZone)));
        }}
      >
        {loading ? "Loading…" : "Preview the messages"}
      </Button>
      <p role="status" className="sr-only">
        {preview?.messages ? `Preview shown below: ${preview.messages.length} messages.` : ""}
      </p>
      {preview?.messages ? (
        <dl className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm" data-testid="channel-preview">
          {preview.messages.map((m) => (
            <div key={m.label}>
              <dt className="font-medium">{m.label}</dt>
              <dd className="text-muted-foreground">{m.text}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {preview?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {preview.error}
        </p>
      ) : null}
    </div>
  );
}
