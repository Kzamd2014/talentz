/**
 * Hides names and contact details in text the practitioner wrote, in a way
 * that can be undone: each becomes a numbered token before the text goes to
 * the AI, and the tokens in its answer are turned back afterwards. For survey
 * comments use redact(), which can't be undone.
 */
const ROLE_WORDS = new Set([
  "the", "and", "for", "head", "director", "manager", "lead", "leader", "chief", "officer", "senior", "junior", "team", "teams", "group", "vice",
  "president", "sales", "finance", "operations", "service", "desk", "shift", "supervisor", "supervisors", "sponsor", "project", "change", "people",
]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type Hidden = { text: string; restore: (answer: string) => string };

export function hideNames(text: string, knownNames: string[]): Hidden {
  const found: string[] = [];
  const token = (value: string) => {
    let n = found.indexOf(value);
    if (n < 0) n = found.push(value) - 1;
    return `PERSON_${n + 1}`;
  };
  let out = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, token)
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, token)
    .replace(/(?<![\w])\+?\d[\d\s().-]{6,}\d/g, token);

  // Whole names first, then each word of them, longest first.
  const whole = knownNames.map((n) => n.trim()).filter((n) => n.split(/\s+/).some((w) => w.length >= 3 && !ROLE_WORDS.has(w.toLowerCase())));
  const words = whole.flatMap((n) => n.split(/[^\p{L}'-]+/u)).filter((w) => w.length >= 3 && /^\p{Lu}/u.test(w) && !ROLE_WORDS.has(w.toLowerCase()));
  const names = [...new Set([...whole, ...words])].sort((a, b) => b.length - a.length);
  if (names.length) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${names.map(escape).join("|")})(?![\\p{L}\\p{N}_])`, "gu"), token);
  }
  return { text: out, restore: (answer) => answer.replace(/PERSON_(\d+)/g, (_, n: string) => found[Number(n) - 1] ?? "[name]") };
}
