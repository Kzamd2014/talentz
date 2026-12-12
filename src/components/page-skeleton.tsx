import { cn } from "@/lib/utils";

/**
 * A calm placeholder shaped like a page (heading, summary strip, two panels)
 * shown while a page loads, instead of a bare "Loading…" line. Screen readers
 * hear "Loading".
 */
export function PageSkeleton({ className }: { className?: string }) {
  const block = "rounded-xl bg-foreground/[0.06] motion-safe:animate-pulse";
  return (
    <div role="status" className={cn("space-y-6", className)} data-testid="page-skeleton">
      <span className="sr-only">Loading</span>
      <div aria-hidden="true" className="space-y-6">
        <div className={cn(block, "h-9 w-2/3 max-w-md")} />
        <div className={cn(block, "h-24")} />
        <div className="grid gap-4 md:grid-cols-2">
          <div className={cn(block, "h-48")} />
          <div className={cn(block, "h-48")} />
        </div>
      </div>
    </div>
  );
}
