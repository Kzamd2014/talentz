"use client";

import { useEffect } from "react";

/** Pages already visited stay in the document, hidden, and can hold the same id: take the one on show. */
function visible(id: string) {
  const all = [...document.querySelectorAll<HTMLElement>(`[id="${CSS.escape(id)}"]`)];
  return all.find((el) => el.checkVisibility?.() ?? true) ?? null;
}

/**
 * Whether someone got going before this page was ready: it is the page the
 * browser loaded, not one the app moved on to, and something has focus already.
 */
function alreadyStarted() {
  const [loaded] = performance.getEntriesByType?.("navigation") ?? [];
  return loaded?.name === window.location.href && document.activeElement !== document.body;
}

/**
 * After a redirect that ends with a message, move focus to an element (such
 * as the page heading, with tabIndex -1) so screen readers land there and
 * read the message that follows. Someone who has already pressed or clicked
 * something on the new page keeps their place.
 */
export function FocusOnMount({ id }: { id: string }) {
  useEffect(() => {
    // Wait a moment: the router settles focus and scroll after a navigation.
    const timer = setTimeout(() => {
      if (!alreadyStarted()) visible(id)?.focus();
    }, 100);
    const cancel = () => clearTimeout(timer);
    document.addEventListener("pointerdown", cancel, true);
    document.addEventListener("keydown", cancel, true);
    return () => {
      cancel();
      document.removeEventListener("pointerdown", cancel, true);
      document.removeEventListener("keydown", cancel, true);
    };
  }, [id]);
  return null;
}
