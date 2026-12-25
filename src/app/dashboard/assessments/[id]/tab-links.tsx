"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** `also` lists pages opened from a tab that have no tab of their own: the tab stays marked there and on pages below them. */
export function TabLinks({ links }: { links: { href: string; label: string; also?: string[] }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Assessment sections">
      {/* On phones the tabs wrap onto a second line, so none of them is hidden off the side. */}
      <ul className="flex flex-wrap gap-x-1 shadow-[inset_0_-1px_0_var(--color-border)]">
        {links.map((l) => {
          const current = pathname === l.href ? "page" : l.also?.some((page) => pathname === page || pathname.startsWith(`${page}/`)) ? "true" : undefined;
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={current}
                className={cn(
                  "inline-block rounded-t-sm border-b-[3px] px-3 py-2.5 text-sm whitespace-nowrap sm:px-3.5 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  current ? "border-brass font-semibold text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
