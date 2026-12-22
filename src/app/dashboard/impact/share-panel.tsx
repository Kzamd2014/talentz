"use client";

import { SharePanel, type ShareRow } from "@/components/share/share-panel";
import { createImpactShareAction, type ImpactChoice, turnOffImpactShareAction } from "./share-actions";

/** Make, copy and turn off read-only impact links for leaders. */
export function ImpactSharePanel({
  choice,
  choiceText,
  canShare,
  shares,
  now,
}: {
  choice: ImpactChoice;
  /** What the link will show, in words, e.g. "Last 12 months · All change projects · Everyone". */
  choiceText: string;
  canShare: boolean;
  shares: ShareRow[];
  now: string;
}) {
  if (!canShare && shares.length === 0) return null;
  return (
    <SharePanel
      create={createImpactShareAction.bind(null, choice)}
      turnOff={turnOffImpactShareAction}
      listName="Impact links"
      shares={shares}
      now={now}
      canCreate={canShare}
      cantCreate="There's no change to show for this choice yet, so there's nothing new to share."
      intro={
        <>
          <p>
            Make a read-only link to these figures for someone without an account. It shows the figures as they are now and
            doesn&apos;t change later, so make a new link when there is more to show. It includes surveys, change readiness, adoption
            and succession (with 5 or more key roles); 360 cohorts and talent reviews stay here. It only uses figures that passed the
            5-response floor and never shows comments. Survey, change and measure titles appear as you wrote them. Anyone with the link
            can open it until it expires or you turn it off.
          </p>
          {canShare ? (
            <p className="mt-2 font-medium text-foreground" data-testid="share-will-show">
              This link will show: {choiceText}.
            </p>
          ) : null}
        </>
      }
    />
  );
}
