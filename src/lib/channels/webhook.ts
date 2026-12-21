/**
 * Posting to a Slack or Teams incoming webhook (Release 5). No Slack or Teams
 * app, account or paid plan is needed from Talentz: the organization makes an
 * incoming webhook in its own workspace and pastes the address in Settings.
 *
 * Only addresses on Slack's and Microsoft's own webhook hosts are accepted,
 * over https, so the setting can't be used to make Talentz call anything else.
 */
import { assertSafeForChannel } from "./messages";

export type ChannelKind = "slack" | "teams";

const HOSTS: Record<ChannelKind, RegExp> = {
  slack: /^hooks\.slack\.com$/,
  // Teams Workflows ("Post to a channel when a webhook request is received") and the older connectors.
  teams: /(^|\.)(webhook\.office\.com|logic\.azure\.com|environment\.api\.powerplatform\.com)$/,
};

export const WEBHOOK_HELP: Record<ChannelKind, string> = {
  slack: "A Slack incoming webhook address starts with https://hooks.slack.com/",
  teams: "A Teams workflow webhook address is on logic.azure.com, powerplatform.com or webhook.office.com.",
};

/** The webhook address, cleaned, or null if it isn't one of that service's own. */
export function checkWebhookUrl(kind: ChannelKind, value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  if (!HOSTS[kind].test(url.hostname.toLowerCase())) return null;
  if (url.href.length > 2000) return null;
  return url.href;
}

/** Enough of the address to recognize it, never enough to use it. */
export function maskWebhookUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.hostname}/…${url.href.slice(-4)}`;
  } catch {
    return "saved";
  }
}

/** What each service expects: plain text for Slack, an Adaptive Card for Teams workflows. */
export function payloadFor(kind: ChannelKind, text: string): unknown {
  if (kind === "slack") return { text };
  return {
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: {
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
          type: "AdaptiveCard",
          version: "1.4",
          body: [{ type: "TextBlock", text, wrap: true }],
        },
      },
    ],
  };
}

export type PostResult = { ok: true } | { ok: false; error: string };

/** Post one message. Never throws for a failed post: the caller records it and carries on. */
export async function postToChannel(
  kind: ChannelKind,
  address: string,
  text: string,
  fetcher: typeof fetch = fetch,
): Promise<PostResult> {
  const url = checkWebhookUrl(kind, address);
  if (!url) return { ok: false, error: "The webhook address isn't a Slack or Teams one." };
  assertSafeForChannel(text);
  try {
    const res = await fetcher(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payloadFor(kind, text)),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, error: `The channel answered ${res.status}.` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error && error.name === "TimeoutError" ? "The channel took too long to answer." : "The channel couldn't be reached." };
  }
}
