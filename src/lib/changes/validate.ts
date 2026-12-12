/** Checks for a change's details, as typed by a practitioner. Never trusts the shape of the input. */

export const CHANGE_LIMITS = { name: 120, description: 1000, roundLabel: 60 } as const;

/** Suggested labels for an assessment's place in a change. Free text is allowed too. */
export const ROUND_LABELS = ["Baseline", "Mid-point", "After go-live"] as const;

export type ChangeFieldErrors = Partial<Record<"name" | "description" | "startDate" | "goLiveDate", string>>;

export type ChangeInput = { name: string; description: string | null; startDate: string; goLiveDate: string | null };

const tidy = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

/** A real calendar date written YYYY-MM-DD, or null. */
export function cleanDate(value: unknown): string | null {
  const text = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) return null;
  const year = date.getUTCFullYear();
  return year >= 2000 && year <= 2100 ? text : null;
}

export function validateChange(input: {
  name?: unknown;
  description?: unknown;
  startDate?: unknown;
  goLiveDate?: unknown;
}): { ok: true; change: ChangeInput } | { ok: false; errors: string[]; fieldErrors: ChangeFieldErrors } {
  const fieldErrors: ChangeFieldErrors = {};
  const name = tidy(input.name);
  if (!name) fieldErrors.name = "Give the change a name.";
  else if (name.length > CHANGE_LIMITS.name) fieldErrors.name = `Keep the name under ${CHANGE_LIMITS.name} characters.`;

  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (description.length > CHANGE_LIMITS.description) {
    fieldErrors.description = `Keep the description under ${CHANGE_LIMITS.description} characters.`;
  }

  const startDate = cleanDate(input.startDate);
  if (!startDate) fieldErrors.startDate = "Enter the date the change starts.";
  const goLiveRaw = typeof input.goLiveDate === "string" ? input.goLiveDate.trim() : "";
  const goLiveDate = goLiveRaw ? cleanDate(goLiveRaw) : null;
  if (goLiveRaw && !goLiveDate) fieldErrors.goLiveDate = "The go-live date doesn't look right.";
  else if (startDate && goLiveDate && goLiveDate < startDate) fieldErrors.goLiveDate = "The go-live date can't be before the start date.";

  const errors = Object.values(fieldErrors);
  if (errors.length) return { ok: false, errors, fieldErrors };
  return { ok: true, change: { name, description: description || null, startDate: startDate!, goLiveDate } };
}

/** A round label, or null to clear it. Returns false when it is too long. */
export function cleanRoundLabel(value: unknown): string | null | false {
  const label = tidy(value);
  if (!label) return null;
  return label.length > CHANGE_LIMITS.roundLabel ? false : label;
}
