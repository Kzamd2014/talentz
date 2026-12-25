/**
 * Hides names and contact details in text the practitioner wrote, in a way
 * that can be undone: each becomes a numbered token before the text goes to
 * the AI, and the tokens in its answer are turned back afterwards. For survey
 * comments use redact(), which can't be undone.
 */
const ROLE_WORDS = new Set([
  "the", "and", "for", "of", "in", "at", "to", "head", "director", "manager", "lead", "leader", "chief", "officer", "senior", "junior", "team", "teams", "group", "vice",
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
    .normalize("NFC")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, token)
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, token)
    .replace(/(?<![\w])\+?\d[\d\s().-]{6,}\d/g, token);

  const isRole = (w: string) => ROLE_WORDS.has(w.toLowerCase());
  const names = knownNames.map((n) => n.normalize("NFC").trim()).filter(Boolean);
  const hide = (patterns: string[], flags: string) => {
    if (!patterns.length) return;
    const any = [...new Set(patterns)].sort((a, b) => b.length - a.length).join("|");
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${any})(?![\\p{L}\\p{N}_])`, flags), token);
  };
  // Full names in any case and spacing, unless every word is a job title.
  const full = names.map((n) => n.split(/\s+/)).filter((words) => words.length > 1 && !words.every(isRole));
  hide(full.map((words) => words.map(escape).join("\\s+")), "giu");
  // Then each word of a name, only as a name is written ("Mark" or "MARK", so "mark the date" stays).
  const words = names
    .flatMap((n) => n.split(/[^\p{L}']+/u))
    .filter((w) => w.length >= 2 && !isRole(w) && !/^\p{Lu}{2}$/u.test(w))
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  hide([...words, ...words.filter((w) => w.length >= 3).map((w) => w.toUpperCase())].map(escape), "gu");
  return { text: out, restore: (answer) => answer.replace(/PERSON_(\d+)/g, (_, n: string) => found[Number(n) - 1] ?? "[name]") };
}
