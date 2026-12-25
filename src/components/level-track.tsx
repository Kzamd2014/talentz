import { cn } from "@/lib/utils";

/**
 * Five steps, filled up to `from`, with the extra steps up to `to` outlined.
 * Only a picture: the levels are always written beside it.
 */
export function LevelTrack({ from, to }: { from: number | null; to: number | null }) {
  const [a, b] = [from ?? 0, to ?? 0];
  return (
    <span aria-hidden="true" className="inline-flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className={cn("h-3 w-5 rounded-sm border border-foreground/15", n <= Math.min(a, b) && "border-primary bg-primary", n > a && n <= b && "border-2 border-brass bg-brass/20", n > b && n <= a && "border-primary/40 bg-primary/20")}
        />
      ))}
    </span>
  );
}
