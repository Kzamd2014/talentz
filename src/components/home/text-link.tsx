import Link from "next/link";
import type { ReactNode } from "react";

/** A bold underlined link that stands on its own, used across the home page. */
export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-block rounded-sm py-2 font-semibold text-brass-foreground underline decoration-2 underline-offset-[6px] hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {children}
    </Link>
  );
}
