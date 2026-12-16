import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * True once the page is running in the browser. Recharts draws with random
 * ids, which a prerendered page can't hold, so charts wait for this and keep
 * their space with a placeholder until then.
 */
export function useMounted() {
  return useSyncExternalStore(noop, () => true, () => false);
}
