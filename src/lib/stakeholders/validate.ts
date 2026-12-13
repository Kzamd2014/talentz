/** Checks for a stakeholder, as typed by a practitioner. Never trusts the shape of the input. */

export const STAKEHOLDER_LIMITS = { name: 120, group: 80, notes: 1000, action: 300, actionOwner: 120 } as const;

/** Plain words for each step of the grid, 1 to 5. */
export const INFLUENCE_WORDS = ["Very low", "Low", "Medium", "High", "Very high"] as const;
export const SUPPORT_WORDS = ["Resisting", "Doubtful", "Neutral", "Supportive", "Championing"] as const;

export const influenceWord = (n: number) => INFLUENCE_WORDS[n - 1] ?? "";
export const supportWord = (n: number) => SUPPORT_WORDS[n - 1] ?? "";

export type StakeholderField = "name" | "group" | "notes" | "influence" | "support" | "action" | "actionOwner";
export type StakeholderFieldErrors = Partial<Record<StakeholderField, string>>;

export type StakeholderInput = {
  name: string;
  group: string | null;
  notes: string | null;
  influence: number;
  support: number;
  action: string | null;
  actionOwner: string | null;
};

const tidy = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");
const multiline = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/** A whole number from 1 to 5, or null. */
export function cleanLevel(value: unknown): number | null {
  const text = typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
  return /^[1-5]$/.test(text) ? Number(text) : null;
}

/**
 * With `keepBlankName` (an edit in pseudonymous mode, where the form can't show
 * the name), a blank name is allowed and comes back as "", meaning keep it.
 */
export function validateStakeholder(input: Partial<Record<StakeholderField, unknown>>, { keepBlankName = false } = {}):
  | { ok: true; stakeholder: StakeholderInput }
  | { ok: false; errors: string[]; fieldErrors: StakeholderFieldErrors } {
  const fieldErrors: StakeholderFieldErrors = {};
  const text = (field: Exclude<StakeholderField, "influence" | "support">, label: string, value: string) => {
    if (value.length > STAKEHOLDER_LIMITS[field]) fieldErrors[field] = `Keep ${label} under ${STAKEHOLDER_LIMITS[field]} characters.`;
    return value || null;
  };

  const name = tidy(input.name);
  if (!name && !keepBlankName) fieldErrors.name = "Give a name or role.";
  else text("name", "the name or role", name);
  const group = text("group", "the group", tidy(input.group));
  const notes = text("notes", "the notes", multiline(input.notes));
  const influence = cleanLevel(input.influence);
  if (influence === null) fieldErrors.influence = "Choose how much influence they have.";
  const support = cleanLevel(input.support);
  if (support === null) fieldErrors.support = "Choose where they stand on the change.";
  const action = text("action", "the action", multiline(input.action));
  const actionOwner = text("actionOwner", "the owner", tidy(input.actionOwner));

  const errors = Object.values(fieldErrors);
  if (errors.length) return { ok: false, errors, fieldErrors };
  return { ok: true, stakeholder: { name, group, notes, influence: influence!, support: support!, action, actionOwner } };
}
