"use client";

import { useEffect, useRef } from "react";
import { TURNSTILE_SIGN_IN_ACTION } from "@/lib/turnstile";

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile missing")));
    script.onerror = () => {
      scriptPromise = undefined;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Cloudflare's bot check. It adds a hidden `cf-turnstile-response` field to the
 * form it sits in, and usually needs nothing from the person. A new token is
 * fetched whenever `resetKey` changes, because each token works only once.
 */
export function Turnstile({
  siteKey,
  resetKey,
  onLoadError,
}: {
  siteKey: string;
  resetKey: unknown;
  onLoadError?: () => void;
}) {
  const reportLoadError = useRef(onLoadError);
  useEffect(() => {
    reportLoadError.current = onLoadError;
  }, [onLoadError]);
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !container.current) return;
        const id = api.render(container.current, {
          sitekey: siteKey,
          action: TURNSTILE_SIGN_IN_ACTION,
          size: "flexible",
          appearance: "interaction-only",
          "error-callback": () => reportLoadError.current?.(),
        });
        widget.current = { api, id };
      })
      .catch((error) => {
        console.error(error);
        if (!cancelled) reportLoadError.current?.();
      });
    return () => {
      cancelled = true;
      if (widget.current) widget.current.api.remove(widget.current.id);
      widget.current = null;
    };
  }, [siteKey]);

  useEffect(() => {
    if (widget.current) widget.current.api.reset(widget.current.id);
  }, [resetKey]);

  return <div ref={container} data-testid="turnstile" />;
}
