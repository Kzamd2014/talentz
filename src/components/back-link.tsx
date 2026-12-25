import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The way back to the page above this one, the same everywhere. Give it the
 * name of that page: it shows "← Talent reviews" and is read out as "Back to
 * Talent reviews". Pages in the menu don't need one.
 */
export function BackLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <p className={cn("text-sm print:hidden", className)}>
      <Link
        href={href}
        className="inline-block rounded-sm py-0.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span aria-hidden="true">← </span>
        <span className="sr-only">Back to </span>
        {children}
      </Link>
    </p>
  );
}
