import type { KeyboardEvent } from "react";

/**
 * For a form with a bar stuck to the bottom of the window. Browsers scroll only the typing line of a
 * multi-line box into view, which can leave the rest under the bar. After Tab, show the whole box,
 * keeping its scroll margin. Clicks are left alone, so the page never moves under the mouse.
 */
export function showWholeField(event: KeyboardEvent<HTMLElement>) {
  if (event.key === "Tab" && event.target instanceof HTMLTextAreaElement) event.target.scrollIntoView({ block: "nearest" });
}
