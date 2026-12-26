"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** The id a "#section" address points at, or "" when there is none. */
function decodeHash(hash: string) {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return "";
  }
}

/**
 * Keeps a keyboard user's place when a link or form inside the page opens another page. The control
 * they used is gone by then, and Firefox and Safari carry on from the very end of the page, so the
 * next Tab lands in the footer. Moving focus to the new page's content puts it at the top instead.
 * It steps back when something already has focus: a menu link that is still there, or a page that
 * places focus itself.
 */
export function FocusAfterNavigation() {
  const pathname = usePathname();
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    // A link to a section of a page: the browser goes there.
    if (document.getElementById(decodeHash(window.location.hash))) return;
    // After the router has settled, and after FocusOnMount.
    const timer = setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body && active.getClientRects().length) return;
      const main = [...document.querySelectorAll("main")].find((el) => el.getClientRects().length);
      if (!main) return;
      // Only for now: left on, a click anywhere in the page would move focus here.
      main.tabIndex = -1;
      const left = () => {
        // Switching to another window also sends "blur", but focus is still here on the way back.
        if (document.activeElement === main) return;
        main.removeAttribute("tabindex");
        main.removeEventListener("blur", left);
      };
      main.addEventListener("blur", left);
      main.focus({ preventScroll: true });
    }, 150);
    return () => clearTimeout(timer);
  }, [pathname]);
  return null;
}
