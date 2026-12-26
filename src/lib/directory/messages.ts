import type { CheckProblem, ConnectProblem, OpenProblem } from "@/lib/data/directory";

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

/** What to tell the owner when the directory can't be read or the changes can't be saved. */
export const READ_PROBLEMS: Record<OpenProblem | "none-chosen" | "changed" | "not-owner" | "not-saved", string> = {
  ended: "Access to your staff directory has ended, so nothing was changed. Reconnect it to carry on.",
  "not-connected": "No staff directory is connected, so nothing was changed.",
  "not-set-up": "The keys for this connection are missing or have changed, so nothing was changed. Ask whoever set up Talentz to check them.",
  "not-admin": "The account that connected can no longer read the whole staff list, so nothing was changed. Reconnect with an administrator's account.",
  wider: "The connection now gives Talentz more access than it asks for, so the directory wasn't read and nothing was changed. Ask whoever set up Talentz to allow only the read-only staff list permission.",
  failed: "The staff directory couldn't be read completely, so nothing was changed. Please try again in a few minutes.",
  "none-chosen": "Choose at least one department.",
  changed: "The directory or your people list changed after this preview was made, so nothing was changed. Here is the current preview.",
  "not-owner": "Only an owner of your organization can do this, so nothing was changed.",
  "not-saved": "The changes couldn't be saved, so nothing was changed. Please try again.",
};

/** Why the last daily check didn't work, for the Connections page. */
export const CHECK_PROBLEMS: Record<CheckProblem, string> = {
  ended: "The last check didn't work: access has ended. Reconnect to carry on.",
  "not-connected": "The last check didn't work: no staff directory is connected.",
  "not-set-up": "The last check didn't work: the keys for this connection are missing or have changed. Ask whoever set up Talentz to check them.",
  "not-admin": "The last check didn't work: the account that connected can no longer read the whole staff list. Reconnect with an administrator's account.",
  wider: "The last check didn't work: the connection now gives more access than Talentz asks for, so it wasn't used. Ask whoever set up Talentz to allow only the read-only staff list permission.",
  failed: "The last check couldn't read the whole directory. Talentz tries again every day.",
  "too-many": "The last check didn't work: the chosen departments now have more than 20,000 people. Choose fewer departments.",
  "none-chosen": "No departments are chosen yet.",
};
