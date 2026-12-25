/** Focus the first of these that is there and can be used, once the list has changed. */
export const focusFirst = (...ids: string[]) =>
  setTimeout(() => ids.map((id) => document.getElementById(id)).find((el) => el && !(el as HTMLButtonElement).disabled)?.focus());

/** After a move, stay on the button that was pressed, or on its opposite at the end of the list. */
export const focusMoved = (rowId: string, by: -1 | 1) =>
  focusFirst(...(by < 0 ? ["up", "down"] : ["down", "up"]).map((way) => `${rowId}-${way}`));
