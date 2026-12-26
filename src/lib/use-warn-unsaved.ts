"use client";

import { useEffect, useRef } from "react";

export const LEAVE_UNSAVED = "Your changes on this page aren't saved. Leave without saving?";

/**
 * Ask before leaving a page with edits that aren't saved: closing or reloading the tab, or following
 * a link in Talentz. Links that open a new tab, download a file or stay on the page don't ask.
 * Returns a function to call before a reload the person has already agreed to.
 */
export function useWarnUnsaved(unsaved: boolean) {
  const agreed = useRef(false);
  useEffect(() => {
    if (!unsaved) return;
    agreed.current = false;
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!agreed.current) event.preventDefault();
    };
    // Before Next.js sees the click, so that saying no stops its navigation too.
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const to = new URL(link.href, location.href);
      if (!to.protocol.startsWith("http") || (to.pathname === location.pathname && to.search === location.search)) return;
      if (window.confirm(LEAVE_UNSAVED)) agreed.current = true;
      else {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [unsaved]);
  return () => {
    agreed.current = true;
  };
}
