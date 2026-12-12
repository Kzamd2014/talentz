"use client";

/** Says when results were frozen, in the reader's own time zone. */
export function FrozenNote({ frozenAt }: { frozenAt: string }) {
  const when = new Date(frozenAt).toLocaleDateString(undefined, { dateStyle: "long" });
  return (
    <p className="text-sm text-muted-foreground" data-testid="results-frozen">
      Results frozen on{" "}
      <time dateTime={frozenAt} suppressHydrationWarning>
        {when}
      </time>
      , when the assessment closed. They won&apos;t change unless it is reopened.
    </p>
  );
}
