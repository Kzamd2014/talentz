/** Retention settings: limits and the check for what an owner typed. Pure; safe for the browser. */

export const RETENTION_LIMITS = {
  inviteDays: { min: 1, max: 3650, default: 30 },
  commentMonths: { min: 1, max: 120, default: 24 },
  planMonths: { min: 1, max: 120, default: 12 },
  reviewMonths: { min: 1, max: 120, default: 24 },
} as const;

export type RetentionSettings = { inviteDays: number; commentMonths: number; planMonths: number; reviewMonths: number };
export type RetentionField = keyof RetentionSettings;

/** Check what an owner typed: whole numbers within the limits. */
export function validateRetention(raw: Partial<Record<RetentionField, unknown>>) {
  const errors: Partial<Record<RetentionField, string>> = {};
  const settings = {} as RetentionSettings;
  const words: Record<RetentionField, string> = { inviteDays: "days", commentMonths: "months", planMonths: "months", reviewMonths: "months" };
  for (const key of Object.keys(RETENTION_LIMITS) as RetentionField[]) {
    const text = typeof raw[key] === "string" ? (raw[key] as string).trim() : String(raw[key] ?? "");
    const n = Number(text);
    const { min, max } = RETENTION_LIMITS[key];
    if (!/^\d+$/.test(text) || n < min || n > max) errors[key] = `Enter a whole number of ${words[key]} from ${min} to ${max}.`;
    else settings[key] = n;
  }
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, settings };
}
