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
 * Whether a Turnstile error should be shown now. Set-up errors (wrong key,
 * site not allowed: 110xxx) and load failures won't fix themselves, so they
 * show at once. Others usually pass when Turnstile retries on its own, so they
 * show only once a retry has failed too.
 */
export function shouldReportTurnstileError(code: string | undefined, errorsSoFar: number): boolean {
  if (!code || /^(100|110|200)/.test(code)) return true;
  return errorsSoFar >= 2;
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
  onReady,
}: {
  siteKey: string;
  resetKey: unknown;
  /** Called with Cloudflare's error code (when there is one) once the check has failed for good. */
  onLoadError?: (code?: string) => void;
  /** Called when the check has passed, so an earlier error can be cleared. */
  onReady?: () => void;
}) {
  const reportLoadError = useRef(onLoadError);
  const reportReady = useRef(onReady);
  useEffect(() => {
    reportLoadError.current = onLoadError;
    reportReady.current = onReady;
  }, [onLoadError, onReady]);
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let errors = 0;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !container.current) return;
        const id = api.render(container.current, {
          sitekey: siteKey,
          action: TURNSTILE_SIGN_IN_ACTION,
          size: "flexible",
          appearance: "interaction-only",
          theme: "light",
          callback: () => reportReady.current?.(),
          "error-callback": (code?: string | number) => {
            errors += 1;
            const text = code === undefined ? undefined : String(code);
            // Logged so a failure can be looked up in Cloudflare's error code list.
            console.warn(`Cloudflare Turnstile error ${text ?? "(no code)"}`);
            if (shouldReportTurnstileError(text, errors)) reportLoadError.current?.(text);
            return true;
          },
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
