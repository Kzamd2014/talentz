"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { saveTalentSettingsAction, type TalentSettingsState } from "./actions";

/**
 * Two switches for owners. Submitted by hand rather than as a form action:
 * React resets a form after an action, which unticks controlled checkboxes.
 */
export function TalentSettingsForm({ settings }: { settings: { managersCanPropose: boolean; sharePlacementWithPerson: boolean } }) {
  const [state, setState] = useState<TalentSettingsState>({});
  const [pending, start] = useTransition();
  const [v, setV] = useState(settings);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const data = new FormData(e.currentTarget);
        start(async () => setState(await saveTalentSettingsAction({}, data)));
      }}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          id="talent-managers-propose"
          name="managersCanPropose"
          checked={v.managersCanPropose}
          onChange={(e) => setV({ ...v, managersCanPropose: e.target.checked })}
          className="mt-1 size-4"
          aria-describedby="talent-managers-propose-hint"
        />
        <div className="space-y-1">
          <label htmlFor="talent-managers-propose" className="text-sm font-medium">
            Managers can propose placements
          </label>
          <p id="talent-managers-propose-hint" className="text-sm text-muted-foreground">
            Managers of the teams in an open review suggest where their own people sit. You still agree the final placement. Turning this off keeps proposals already made until you use or change them.
          </p>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          id="talent-share-person"
          name="sharePlacementWithPerson"
          checked={v.sharePlacementWithPerson}
          onChange={(e) => setV({ ...v, sharePlacementWithPerson: e.target.checked })}
          className="mt-1 size-4"
          aria-describedby="talent-share-person-hint"
        />
        <div className="space-y-1">
          <label htmlFor="talent-share-person" className="text-sm font-medium">
            People see their own placement on their plan page
          </label>
          <p id="talent-share-person-hint" className="text-sm text-muted-foreground">
            Off by default. When on, someone with a development plan sees the box they were placed in at the last closed review, with what it
            means. They never see notes, proposals, open reviews or succession.
          </p>
        </div>
      </div>
      <Button type="submit" aria-disabled={pending || undefined}>
        {pending ? "Saving…" : "Save talent settings"}
      </Button>
      <p role="status" className="text-sm" data-testid="talent-settings-status">
        {state.error ? <span className="text-destructive">{state.error}</span> : (state.message ?? "")}
      </p>
    </form>
  );
}
