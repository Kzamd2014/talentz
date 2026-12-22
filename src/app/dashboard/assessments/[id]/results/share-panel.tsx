"use client";

import { SharePanel as Panel, type ShareRow } from "@/components/share/share-panel";
import { createShareAction, turnOffShareAction } from "./share-actions";

export type { ShareRow };

/** Make, copy and turn off read-only report links for leaders. */
export function SharePanel({ assessmentId, shares, now }: { assessmentId: string; shares: ShareRow[]; now: string }) {
  return (
    <Panel
      create={createShareAction.bind(null, assessmentId)}
      turnOff={(id) => turnOffShareAction(assessmentId, id)}
      listName="Share links for this report"
      shares={shares}
      now={now}
      intro={
        <p>
          Make a read-only link to this report for someone without an account. It shows nothing while fewer than 5
          people have answered, and its figures move on only after every 5 more responses, so no one&apos;s answers can
          be worked out by comparing two visits. It shows comment themes, never the comments themselves, and your
          action plan as you wrote it. Anyone with the link can open it until it expires or you turn it off.
        </p>
      }
    />
  );
}
