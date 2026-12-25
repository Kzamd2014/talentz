/**
 * How a change affects one group: what changes for them, and how much.
 * Typed by a practitioner, never worked out from survey answers. Pure checks
 * and wording; never trusts the shape of the input.
 */

export const IMPACT_LIMITS = { group: 80, before: 600, after: 600, people: 1_000_000 } as const;

/** The parts of someone's work a change can touch, in the order they're asked. */
export const ASPECTS = [
  { key: "tasks", label: "Daily tasks", hint: "Steps and routines" },
  { key: "tools", label: "Tools and systems", hint: "Software, equipment, forms" },
  { key: "role", label: "Role and duties", hint: "What they are responsible for" },
  { key: "skills", label: "Skills needed", hint: "What they have to learn" },
  { key: "team", label: "Team and manager", hint: "Who they work with and report to" },
  { key: "place", label: "Place and hours", hint: "Where and when they work" },
  { key: "pay", label: "Pay and benefits", hint: "What they are paid or offered" },
  { key: "goals", label: "Goals", hint: "How their work is judged" },
] as const;

export type Aspect = (typeof ASPECTS)[number]["key"];

/** Index is the size, 0 to 3. */
export const SIZE_WORDS = ["No change", "Small", "Medium", "Large"] as const;
export const SIZE_HINTS = ["", "a short briefing is enough", "needs practice or training", "a very different way of working"] as const;
export const sizeWord = (n: number) => SIZE_WORDS[n] ?? "";

/** Only aspects that change are kept, each 1 to 3. */
export type ImpactSizes = Partial<Record<Aspect, number>>;

/** How big the change is for a group overall: its biggest part, 1 to 3. 0 when nothing is sized. */
export const overallSize = (sizes: ImpactSizes) => Math.max(0, ...ASPECTS.map((a) => sizes[a.key] ?? 0));

/** The parts that change the most for a group, in the order they're asked. */
export function biggestParts(sizes: ImpactSizes): string[] {
  const top = overallSize(sizes);
  return top ? ASPECTS.filter((a) => sizes[a.key] === top).map((a) => a.label) : [];
}

export type ImpactInput = { group: string; people: number | null; sizes: ImpactSizes; before: string | null; after: string | null };

export type ImpactField = "group" | "people" | "before" | "after" | "sizes" | Aspect;
export type ImpactFieldErrors = Partial<Record<ImpactField, string>>;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const tidy = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");
const multiline = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function validateImpact(input: Partial<Record<ImpactField, unknown>>):
  | { ok: true; impact: ImpactInput }
  | { ok: false; errors: string[]; fieldErrors: ImpactFieldErrors } {
  const fieldErrors: ImpactFieldErrors = {};

  const group = tidy(input.group);
  if (!group) fieldErrors.group = "Name the group.";
  else if (group.length > IMPACT_LIMITS.group) fieldErrors.group = `Keep the group under ${IMPACT_LIMITS.group} characters.`;
  else if (EMAIL.test(group)) fieldErrors.group = "This is for groups, not a person. Remove the email address.";

  const typedPeople = tidy(input.people).replace(/(?<=\d),(?=\d{3}\b)/g, "");
  let people: number | null = null;
  if (typedPeople) {
    people = /^\d{1,9}$/.test(typedPeople) ? Number(typedPeople) : NaN;
    if (!(people >= 1 && people <= IMPACT_LIMITS.people)) fieldErrors.people = "Enter a whole number of people, or leave it blank.";
  }

  const sizes: ImpactSizes = {};
  for (const { key, label } of ASPECTS) {
    const value = tidy(input[key]);
    if (value === "" || value === "0") continue;
    if (/^[1-3]$/.test(value)) sizes[key] = Number(value);
    else fieldErrors[key] = `Choose a size for ${label.toLowerCase()}.`;
  }
  if (!Object.keys(sizes).length && !ASPECTS.some((a) => fieldErrors[a.key])) fieldErrors.sizes = "Choose a size for at least one thing that changes.";

  const note = (field: "before" | "after", label: string) => {
    const value = multiline(input[field]);
    if (value.length > IMPACT_LIMITS[field]) fieldErrors[field] = `Keep "${label}" under ${IMPACT_LIMITS[field]} characters.`;
    else if (EMAIL.test(value)) fieldErrors[field] = "Describe the group, not a person. Remove the email address.";
    return value || null;
  };
  const before = note("before", "Today");
  const after = note("after", "After the change");

  const errors = Object.values(fieldErrors);
  if (errors.length) return { ok: false, errors, fieldErrors };
  return { ok: true, impact: { group, people, sizes, before, after } };
}
