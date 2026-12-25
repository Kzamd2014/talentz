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

const APOSTROPHES = /['’‘ʼ]/g;
const bothCases = (c: string) => {
  const [low, high] = [c.toLowerCase(), c.toUpperCase()];
  return low !== high && low.length === c.length && high.length === c.length ? `(?:${low}|${high})` : escape(c);
};

/**
 * A name as people really type it: with or without its accents, with straight
 * or curly apostrophes (or none), and any kind of hyphen. For text in NFD.
 * With `capitals`, letters after the first match in either case.
 */
function spellings(name: string, capitals = false): string {
  return [...name.normalize("NFD").replace(/\p{M}/gu, "")]
    .map((c, n) => {
      if (/['’‘ʼ]/.test(c)) return "['’‘ʼ]?";
      if (/[-‐‑‒–]/.test(c)) return "[-‐‑‒–]";
      return `${capitals && n > 0 ? bothCases(c) : escape(c)}\\p{M}*`;
    })
    .join("");
}

export type Hidden = { text: string; restore: (answer: string) => string };

export function hideNames(text: string, knownNames: string[]): Hidden {
  const found: string[] = [];
  const token = (match: string) => {
    const value = match.normalize("NFC");
    let n = found.indexOf(value);
    if (n < 0) n = found.push(value) - 1;
    return `PERSON_${n + 1}`;
  };
  // Accents apart from their letters while matching, and back together at the end.
  let out = text
    .normalize("NFD")
    .replace(/[\p{L}\p{M}\p{N}_.+-]+@[\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{M}\p{N}_-]+)+/gu, token)
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, token)
    .replace(/(?<![\w])\+?\d[\d\s().-]{6,}\d/g, token);

  const isRole = (w: string) => ROLE_WORDS.has(w.toLowerCase());
  const names = knownNames.map((n) => n.normalize("NFC").replace(APOSTROPHES, "'").trim()).filter(Boolean);
  const hide = (patterns: string[], flags: string) => {
    if (!patterns.length) return;
    const any = [...new Set(patterns)].sort((a, b) => b.length - a.length).join("|");
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}\\p{M}_])(?:${any})(?![\\p{L}\\p{N}\\p{M}_])`, flags), token);
  };
  // Full names in any case and spacing, unless every word is a job title.
  const full = names.map((n) => n.split(/\s+/)).filter((words) => words.length > 1 && !words.every(isRole));
  hide(full.map((words) => words.map((w) => spellings(w)).join("\\s+")), "giu");
  // Then each word of a name, only as a name is written ("Mark" or "MARK", so "mark the date" stays),
  // even when the list holds it all in capitals.
  const words = names
    .flatMap((n) => n.split(/[^\p{L}']+/u))
    .filter((w) => w.length >= 2 && !isRole(w) && !/^\p{Lu}{2}$/u.test(w))
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  hide(words.map((w) => spellings(w, w.length >= 3)), "gu");
  return { text: out.normalize("NFC"), restore: (answer) => answer.replace(/PERSON_(\d+)/g, (_, n: string) => found[Number(n) - 1] ?? "[name]") };
}
