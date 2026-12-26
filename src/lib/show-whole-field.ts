import type { KeyboardEvent } from "react";

const FIELD = "input, select, textarea, button";

/**
 * For a form with a bar stuck to the bottom of the window. Browsers scroll only the typing line of a
 * multi-line box into view, which can leave the rest under the bar, and WebKit ignores the scroll
 * margin of other fields too. After Tab, or an arrow key within a set of choices, show the whole
 * field, keeping its scroll margin. Clicks are left alone, so the page never moves under the mouse.
 */
export function showWholeField({ key, target }: KeyboardEvent<HTMLElement>) {
  if (!(target instanceof HTMLElement) || !target.matches(FIELD)) return;
  if (key === "Tab" || (key.startsWith("Arrow") && target.matches("[type=radio]"))) target.scrollIntoView({ block: "nearest" });
}
