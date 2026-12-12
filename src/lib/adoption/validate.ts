/**
 * Checks for adoption measures and their values, as typed or pasted by a
 * practitioner. Adoption figures describe the organization or a team, never a
 * person, so labels that look like email addresses are refused.
 */
import { cleanDate } from "@/lib/changes/validate";

export const ADOPTION_LIMITS = { name: 100, unit: 20, csvLines: 500 } as const;

export type MeasureField = "name" | "unit" | "target";
export type MeasureFieldErrors = Partial<Record<MeasureField, string>>;
export type MeasureInput = { name: string; unit: string | null; target: number | null };
export type ValueRow = { recordedOn: string; value: number };

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const tidy = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");

/** A plain number such as 42, 42.5, -3 or 1,200, with an optional % sign. Null otherwise. */
export function cleanNumber(value: unknown): number | null {
  const text = (typeof value === "string" ? value : typeof value === "number" ? String(value) : "").trim().replace(/%$/, "").trim();
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(text)) return null;
  const n = Number(text.replaceAll(",", ""));
  return Number.isFinite(n) && Math.abs(n) < 1e12 ? n : null;
}

export function validateMeasure(input: Partial<Record<MeasureField, unknown>>):
  | { ok: true; measure: MeasureInput }
  | { ok: false; errors: string[]; fieldErrors: MeasureFieldErrors } {
  const fieldErrors: MeasureFieldErrors = {};
  const name = tidy(input.name);
  if (!name) fieldErrors.name = "Give the measure a name.";
  else if (name.length > ADOPTION_LIMITS.name) fieldErrors.name = `Keep the name under ${ADOPTION_LIMITS.name} characters.`;
  else if (EMAIL.test(name)) fieldErrors.name = "Measures are for teams or the whole organization, not a person. Remove the email address.";
  const unit = tidy(input.unit);
  if (unit.length > ADOPTION_LIMITS.unit) fieldErrors.unit = `Keep the unit under ${ADOPTION_LIMITS.unit} characters.`;
  else if (EMAIL.test(unit)) fieldErrors.unit = "Remove the email address.";
  const targetText = tidy(input.target);
  const target = targetText ? cleanNumber(targetText) : null;
  if (targetText && target === null) fieldErrors.target = "The target should be a number, such as 80.";

  const errors = Object.values(fieldErrors);
  if (errors.length) return { ok: false, errors, fieldErrors };
  return { ok: true, measure: { name, unit: unit || null, target } };
}

/** One value typed into the form. */
export function validateValue(input: { recordedOn?: unknown; value?: unknown }):
  | { ok: true; row: ValueRow }
  | { ok: false; errors: Partial<Record<"recordedOn" | "value", string>> } {
  const errors: Partial<Record<"recordedOn" | "value", string>> = {};
  const recordedOn = cleanDate(input.recordedOn);
  if (!recordedOn) errors.recordedOn = "Enter the date of this value.";
  const value = cleanNumber(input.value);
  if (value === null) errors.value = "Enter a number, such as 42.";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, row: { recordedOn: recordedOn!, value: value! } };
}

export type CsvProblem = { line: number; message: string };

/**
 * Values pasted from a spreadsheet: one "date, value" pair per line, comma or
 * tab separated. A header line is skipped. Bad lines are reported by number;
 * a later line for the same date wins.
 */
export function parseValuesCsv(text: string): { rows: ValueRow[]; problems: CsvProblem[] } {
  const problems: CsvProblem[] = [];
  const byDate = new Map<string, number>();
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.filter((l) => l.trim()).length > ADOPTION_LIMITS.csvLines) {
    return { rows: [], problems: [{ line: 0, message: `Paste at most ${ADOPTION_LIMITS.csvLines} lines at a time.` }] };
  }
  lines.forEach((raw, index) => {
    const line = index + 1;
    if (!raw.trim()) return;
    if (EMAIL.test(raw)) {
      problems.push({ line, message: "Contains an email address. Adoption values are for teams or the whole organization, not a person." });
      return;
    }
    const cells = raw.includes("\t") ? raw.split("\t") : splitCsv(raw);
    const [dateCell = "", valueCell = "", ...rest] = cells.map((c) => c.trim());
    if (index === 0 && cleanDate(dateCell) === null && cleanNumber(valueCell) === null) return; // a header
    if (rest.some((c) => c)) {
      problems.push({ line, message: "Use two columns: date, then value." });
      return;
    }
    const recordedOn = cleanDate(dateCell);
    const value = cleanNumber(valueCell);
    if (!recordedOn) problems.push({ line, message: `"${dateCell}" isn't a date. Write it as YYYY-MM-DD.` });
    else if (value === null) problems.push({ line, message: `"${valueCell}" isn't a number.` });
    else byDate.set(recordedOn, value);
  });
  const rows = [...byDate].map(([recordedOn, value]) => ({ recordedOn, value })).sort((a, b) => a.recordedOn.localeCompare(b.recordedOn));
  return { rows, problems };
}

/** Split one CSV line on commas, keeping quoted commas ("1,200"). */
function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  cells.push(cell);
  return cells;
}
