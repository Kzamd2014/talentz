"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function TabLinks({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Assessment sections" className="border-b">
      <ul className="flex gap-1 overflow-x-auto">
        {links.map((l) => {
          const current = pathname === l.href;
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "-mb-px inline-block rounded-t-sm border-b-[3px] px-3.5 py-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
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
