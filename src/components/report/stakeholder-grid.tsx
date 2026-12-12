import { needsWinningOver } from "@/lib/changes/plan";
import { INFLUENCE_WORDS, SUPPORT_WORDS } from "@/lib/stakeholders/validate";
import { cn } from "@/lib/utils";

export type GridPerson = { name: string; influence: number; support: number };
const isFocus = needsWinningOver;

/** The grid is a picture of the table below, so screen readers skip it. */
export function StakeholderGrid({ list }: { list: GridPerson[] }) {
  const levels = [5, 4, 3, 2, 1];
  return (
    <div aria-hidden="true" className="print-keep overflow-x-auto rounded-xl border bg-card p-4 shadow-sm" data-testid="stakeholder-grid">
      <div className="grid min-w-[40rem] grid-cols-[6rem_repeat(5,minmax(0,1fr))] gap-1 text-xs">
        {levels.map((influence) => (
          <div key={influence} className="contents">
            <div className="flex items-center pr-2 text-right text-muted-foreground">{INFLUENCE_WORDS[influence - 1]}</div>
            {[1, 2, 3, 4, 5].map((support) => (
              <div
                key={support}
                className={cn(
                  "flex min-h-16 flex-wrap content-start gap-1 rounded-md border p-1.5",
                  isFocus({ influence, support }) ? "border-brass bg-brass/15" : "bg-background",
                )}
              >
                {list
                  .filter((s) => s.influence === influence && s.support === support)
                  .map((s, n) => (
                    <span key={n} className="rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground">
                      {s.name}
                    </span>
                  ))}
              </div>
            ))}
          </div>
        ))}
        <div />
        {SUPPORT_WORDS.map((w) => (
          <div key={w} className="pt-1 text-center text-muted-foreground">
            {w}
          </div>
        ))}
      </div>
      <p className="mt-2 flex justify-between pl-24 text-xs text-muted-foreground">
        <span>Influence ↑</span>
        <span>Support →</span>
      </p>
    </div>
  );
}

