"use client";

import { useRef, useState, useTransition } from "react";
import { ACTION_STATUS_LABELS, type ActionStatus } from "@/lib/dev-plans/validate";
import { OFFLINE, orOffline } from "@/lib/or-offline";

type Item = { key: string; title: string; status: ActionStatus };

type Statuses = Record<string, ActionStatus>;
const NONE: { shown: Statuses; saved: Statuses } = { shown: {}, saved: {} };
/** What to say: the latest news, and every save that failed until it goes through. */
export type StatusMessage = { news: string; errors: Record<string, string> };
const QUIET: StatusMessage = { news: "", errors: {} };
const without = (errors: StatusMessage["errors"], key: string) => Object.fromEntries(Object.entries(errors).filter(([k]) => k !== key));

/**
 * Statuses that save as soon as they change. A save that fails goes back to
 * the last status the server took. `source` is the list from the server: the
 * browser keeps a page someone left, so when they return and a new list
 * arrives, it replaces what was chosen here before.
 */
export function useActionStatuses(source: unknown) {
  const [{ shown }, setStatuses] = useState(NONE);
  const [message, setMessage] = useState(QUIET);
  const [from, setFrom] = useState(source);
  if (from !== source) {
    setFrom(source);
    setStatuses(NONE);
    setMessage(QUIET);
  }
  const [, start] = useTransition();
  const requests = useRef<Record<string, number>>({});

  const setStatus = (item: Item, status: ActionStatus, save: () => Promise<{ ok?: boolean; error?: string }>) => {
    const { key } = item;
    const request = (requests.current[key] ?? 0) + 1;
    requests.current[key] = request;
    setStatuses((now) => ({ ...now, shown: { ...now.shown, [key]: status } }));
    setMessage((now) => ({ news: "Saving…", errors: without(now.errors, key) }));
    start(async () => {
      const result = await orOffline(save(), { error: OFFLINE });
      if (result.ok) setStatuses((now) => ({ ...now, saved: { ...now.saved, [key]: status } }));
      // A newer choice for the same action is on its way, so it has the last word.
      if (requests.current[key] !== request) return;
      if (result.ok) setMessage((now) => ({ ...now, news: `“${item.title}” saved: ${ACTION_STATUS_LABELS[status].toLowerCase()}.` }));
      else {
        setStatuses((now) => ({ ...now, shown: { ...now.shown, [key]: now.saved[key] ?? item.status } }));
        setMessage((now) => ({ news: "", errors: { ...now.errors, [key]: `“${item.title}” wasn't saved. ${result.error ?? "Please try again."}` } }));
      }
    });
  };
  return { statusOf: (item: Pick<Item, "key" | "status">) => shown[item.key] ?? item.status, setStatus, message };
}
