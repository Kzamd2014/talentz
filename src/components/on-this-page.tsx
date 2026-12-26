"use client";

import { useId } from "react";
import { cn } from "@/lib/utils";

export type PageSection = { id: string; label: string };

/**
 * Pages already visited stay in the document, hidden, and can hold the same id. The browser goes to
 * the first one, so where that is hidden, go to the one on show.
 */
function goToVisible(event: React.MouseEvent, id: string) {
  const first = document.getElementById(id);
  if (!first || first.checkVisibility()) return;
  const shown = [...document.querySelectorAll<HTMLElement>(`[id="${CSS.escape(id)}"]`)].find((el) => el.checkVisibility());
  if (!shown) return;
  event.preventDefault();
  if (!shown.hasAttribute("tabindex")) shown.tabIndex = -1;
  shown.focus({ preventScroll: true });
  shown.scrollIntoView();
}

/** Links to the sections of a long page. */
export function OnThisPage({ sections, className, listClassName }: { sections: PageSection[]; className?: string; listClassName?: string }) {
  const heading = useId();
  return (
    <nav aria-labelledby={heading} className={cn("rounded-xl border bg-card p-4 text-sm print:hidden", className)}>
      <p id={heading} className="font-semibold">
        On this page
      </p>
      <ul className={cn("mt-2 flex flex-wrap gap-x-4", listClassName)}>
        {sections.map(({ id, label }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              onClick={(event) => goToVisible(event, id)}
              className="inline-block py-1 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
