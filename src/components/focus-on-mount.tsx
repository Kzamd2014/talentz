"use client";

import { useEffect } from "react";

/** Pages already visited stay in the document, hidden, and can hold the same id: take the one on show. */
function visible(id: string) {
  const all = [...document.querySelectorAll<HTMLElement>(`[id="${CSS.escape(id)}"]`)];
  return all.find((el) => el.checkVisibility?.() ?? true) ?? null;
}

/**
 * After a redirect that ends with a message, move focus to an element (such
 * as the page heading, with tabIndex -1) so screen readers land there and
 * read the message that follows.
 */
export function FocusOnMount({ id }: { id: string }) {
  useEffect(() => {
    // Wait a moment: the router settles focus and scroll after a navigation.
    const timer = setTimeout(() => visible(id)?.focus(), 100);
    return () => clearTimeout(timer);
  }, [id]);
  return null;
}
