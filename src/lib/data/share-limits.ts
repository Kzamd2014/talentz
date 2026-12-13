/** Limits for report share links, shared by the server and the share form. */
export const SHARE_DAYS = [7, 30, 90] as const;
export const DEFAULT_SHARE_DAYS = 30;
export const MAX_LABEL = 80;
/** More than anyone needs on one report; stops a runaway loop filling the table. */
export const MAX_LIVE_SHARES = 20;
