import type { ConnectProblem } from "@/lib/data/directory";

/** What to tell the owner when they come back from Microsoft or Google. Fixed words: nothing a provider sends is shown. */
const RESULTS: Record<ConnectProblem | "connected", string> = {
  connected: "Connected. Nobody has been added or changed.",
  expired: "That connection attempt has expired or was already used. Nothing was connected. Please start again from this page.",
  declined: "The connection wasn't approved, so nothing was connected. An administrator of your Microsoft or Google organization has to approve it.",
  failed: "The connection didn't work, so nothing was saved. Please try again. If it keeps failing, ask whoever set up Talentz to check the connection keys.",
  wider: "That approval gave Talentz more access than it asked for, so it was refused and nothing was saved. Ask whoever set up Talentz to allow only the read-only staff list permission.",
  missing: "The approval didn't include reading the staff list, so nothing was connected. Start again and leave that permission ticked.",
  "not-admin": "That account can't read the whole staff list, so nothing was connected. Start again with an administrator's account.",
  "other-directory": "That is a different organization's directory from the one connected now, so nothing changed. Disconnect first if you want to switch.",
};

export function connectResult(code: string | string[] | undefined): { ok: boolean; needsConnection: boolean; text: string } | null {
  if (typeof code !== "string" || !Object.hasOwn(RESULTS, code)) return null;
  return { ok: code === "connected", needsConnection: code === "connected" || code === "other-directory", text: RESULTS[code as keyof typeof RESULTS] };
}
