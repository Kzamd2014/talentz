/**
 * Take an organization's own details out of a template before it is saved to
 * the library or put in a file. Pure functions; the names come from
 * src/lib/data/template-library.ts.
 *
 * Full names, the organization's name, email addresses, web links and phone
 * numbers are replaced. A single first name or a team name is often an
 * ordinary word ("Grace", "Operations"), so those are pointed out instead.
 */
import { mapTexts, type PackTemplate, plainText } from "./format";

export type OrgDetails = {
  orgName: string;
  /** People, managers and stakeholders, by full name. */
  names: string[];
  /** Teams, and groups on the stakeholder map. */
  groups: string[];
  /** Pseudonymous mode: never say which words match a name, or that any did. */
  hideNames: boolean;
  /** The person a 360 is about: their name becomes {name}. Ignored with hideNames, since it would tell who a code belongs to. */
  subject?: string;
};

export type Cleaned = { template: PackTemplate; replaced: number; check: string[] };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One character of a name, however it was typed: with or without accents, and
 * with any kind of apostrophe or hyphen. Names and text are compared in NFD,
 * where an accent is a separate mark after its letter.
 */
function anyTyping(char: string) {
  if (/['\u2019\u2018\u02bc]/.test(char)) return "['\u2019\u2018\u02bc]";
  if (/[-\u2010\u2011]/.test(char)) return "[-\u2010\u2011]";
  return `${escape(char)}\\p{M}*`;
}
const typedAnyWay = (word: string) => [...word.normalize("NFD").replace(/\p{M}/gu, "")].map(anyTyping).join("");

/** Whole words only, in any alphabet, with any spacing between them. Matches NFD text. */
function wholeWords(terms: string[], flags: string): RegExp | null {
  const parts = [...new Set(terms.map((t) => t.trim()).filter(Boolean))]
    // Longest first, so "Kim Lee Jones" wins over "Kim Lee".
    .sort((a, b) => b.length - a.length)
    .map((t) => t.split(/\s+/).map(typedAnyWay).join("\\s+"));
  return parts.length ? new RegExp(`(?<![\\p{L}\\p{N}\\p{M}])(?:${parts.join("|")})(?![\\p{L}\\p{N}\\p{M}])`, flags) : null;
}

/** The words in a text, without accents or capitals. */
const wordsIn = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const manyWords = (s: string) => /\S\s+\S/.test(s.trim());
/** A one-word name as written, and in capitals: "will" and "change" stay when they're ordinary words. */
const oneWord = (s: string) => [s.trim(), s.trim().toUpperCase()];

export function cleanTemplate(template: PackTemplate, org: OrgDetails): Cleaned {
  // Thousands of names against a long template is slow, so only look for those whose first word is in it at all.
  const present = new Set<string>();
  mapTexts(template, (text) => {
    for (const word of wordsIn(plainText(text))) present.add(word);
    return text;
  });
  const names = org.names.filter((n) => present.has(wordsIn(n)[0]));

  const rules: [RegExp | null, string][] = [
    [/[\p{L}\p{M}\p{N}_.+-]{1,64}@[\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)+/gu, "[email]"],
    [/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "[link]"],
    [/(?<!\w)\+?\d[\d\s().-]{7,}\d(?!\w)/g, "[number]"],
  ];
  if (org.subject?.trim() && !org.hideNames) {
    if (manyWords(org.subject)) rules.push([wholeWords([org.subject], "giu"), "{name}"]);
    rules.push([wholeWords(oneWord(org.subject.trim().split(/\s+/)[0]), "gu"), "{name}"]);
  }
  rules.push([wholeWords(names.filter(manyWords), "giu"), "[name]"]);
  if (org.orgName.trim()) {
    rules.push([manyWords(org.orgName) ? wholeWords([org.orgName], "giu") : wholeWords(oneWord(org.orgName), "gu"), "our organization"]);
  }

  let replaced = 0;
  const cleaned = mapTexts(template, (text) =>
    rules.reduce((out, [pattern, by]) => {
      if (!pattern) return out;
      return out.replace(pattern, () => {
        replaced++;
        return by;
      });
    }, plainText(text).normalize("NFD")).normalize("NFC"),
  );

  if (org.hideNames) {
    return {
      template: cleaned,
      replaced,
      check: ["Pseudonymous mode is on, so Talentz doesn't point out first names or team names here. Read it through and check it names no one."],
    };
  }

  // First names and team names: found, not changed.
  const found = { names: new Set<string>(), groups: new Set<string>() };
  const firstNames = wholeWords(names.map((n) => n.trim().split(/\s+/)[0]).filter((n) => n.length > 1), "gu");
  const groups = wholeWords(org.groups, "gu");
  mapTexts(cleaned, (text) => {
    for (const m of firstNames ? text.normalize("NFD").matchAll(firstNames) : []) found.names.add(m[0].normalize("NFC"));
    for (const m of groups ? text.normalize("NFD").matchAll(groups) : []) found.groups.add(m[0].normalize("NFC"));
    return text;
  });
  const check: string[] = [];
  if (found.names.size) {
    check.push(`These may be people's first names: ${[...found.names].sort().join(", ")}. Check it doesn't name anyone.`);
  }
  if (found.groups.size) check.push(`These match your team or group names: ${[...found.groups].sort().join(", ")}. Check they don't identify your organization.`);
  return { template: cleaned, replaced, check };
}
