"use client";

import { useEffect, useRef } from "react";
import { focusFirst } from "@/lib/list-focus";

/**
 * For a button that goes away or switches off once its work is done. When the work ends and keyboard
 * focus has nowhere to be, put it on the first of these ids that can take it.
 */
export function useKeepPlace(pending: boolean, ...ids: string[]) {
  const was = useRef(false);
  useEffect(() => {
    const ended = was.current && !pending;
    was.current = pending;
    if (!ended) return;
    const at = document.activeElement;
    if (!at || at === document.body || at.matches(":disabled")) focusFirst(...ids);
  });
}
