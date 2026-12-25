"use client";

/** Says when results were frozen, in the reader's own time zone. */
export function FrozenNote({ frozenAt, final = false }: { frozenAt: string; /** It can't be reopened. */ final?: boolean }) {
  const when = new Date(frozenAt).toLocaleDateString(undefined, { dateStyle: "long" });
  return (
    <p className="text-sm text-muted-foreground" data-testid="results-frozen">
      Results frozen on{" "}
      <time dateTime={frozenAt} suppressHydrationWarning>
        {when}
      </time>
      , when the assessment closed. {final ? "They won't change." : "They won't change unless it is reopened."}
    </p>
  );
}

/**
 * Figures move only in steps of 5 new responses (getResults), so up to 4
 * newer responses can be left out. Say so, and why.
 */
export function BehindNote({ behind, frozen }: { behind: number; frozen: boolean }) {
  const these = behind === 1 ? "1 newer response isn't" : `${behind} newer responses aren't`;
  return (
    <p className="text-sm text-muted-foreground" data-testid="results-behind">
      {these} in these figures yet.{" "}
      {frozen
        ? "To protect people's anonymity, figures only move on by 5 or more responses at a time, so they would show only if the assessment is reopened and enough people answer."
        : "To protect people's anonymity, figures only move on once 5 or more new responses are in, so nobody can compare the page before and after one person answers."}
    </p>
  );
}
