/**
 * The order templates are offered in on New assessment. By name, a first-time
 * practitioner would start from "Change readiness"; the short pulse suits most
 * teams. An organization's own templates come first, and any bundled template
 * not listed here goes last.
 */
const ORDER = [
  "engagement-pulse",
  "employee-survey",
  "change-readiness",
  "readiness-published",
  "leadership-competencies",
  "new-joiner",
  "leaver",
  "training-program",
  "training-managers",
];
const FOR_A_CHANGE = ["change-readiness", "readiness-published"];

/** The template suggested to someone starting their first survey. */
export const FIRST_TEMPLATE = "engagement-pulse";

export function orderTemplates<T extends { key: string | null; own: boolean }>(templates: T[], forChange = false): T[] {
  const place = (t: T) => {
    if (forChange && t.key && FOR_A_CHANGE.includes(t.key)) return -100 + FOR_A_CHANGE.indexOf(t.key);
    if (t.own) return -1;
    const at = ORDER.indexOf(t.key ?? "");
    return at === -1 ? ORDER.length : at;
  };
  return [...templates].sort((a, b) => place(a) - place(b));
}
