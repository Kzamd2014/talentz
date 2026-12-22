/**
 * Remove names and contact details from comments before they are sent to an
 * AI provider. This is deliberately cautious: it would rather hide a product
 * name than send a person's name.
 *
 * - Email addresses, web links, phone numbers and @mentions are replaced.
 * - Names taken from the assessment's invite emails (jane.doe@... gives
 *   "jane" and "doe") are replaced wherever they appear, in any case.
 * - Any other capitalized word that doesn't start a sentence is treated as a
 *   possible name and replaced, unless it is a common word (days, months,
 *   "I", "OK"...). Words in all capitals (HR, IT) are kept.
 */

export const NAME = "[name]";

const COMMON = new Set(
  [
    "i", "i'm", "i've", "i'd", "i'll", "ok", "okay",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december",
    "english", "covid", "christmas", "easter", "zoom", "teams", "slack", "excel", "google", "microsoft",
  ],
);

/** Name-like tokens from invite email addresses. */
export function namesFromEmails(emails: string[]): string[] {
  const names = new Set<string>();
  for (const email of emails) {
    const local = email.split("@")[0]?.toLowerCase() ?? "";
    for (const part of local.split(/[^a-z]+/)) {
      if (part.length >= 3) names.add(part);
    }
  }
  return [...names];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function redact(text: string, knownNames: string[] = []): string {
  let out = text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "[link]")
    .replace(/(?<![\w])\+?\d[\d\s().-]{6,}\d/g, "[phone]")
    .replace(/(^|\s)@\w+/g, `$1${NAME}`);

  if (knownNames.length) {
    const pattern = new RegExp(`\\b(${knownNames.map(escape).join("|")})\\b`, "gi");
    out = out.replace(pattern, NAME);
  }

  // Capitalized words that don't start a sentence. Until nothing changes, since
  // a match uses up the letter before the next word ("Mary Jane Watson").
  let previous = "";
  while (previous !== out) {
    previous = out;
    out = out.replace(/([^\s]?)(\s+)([A-Z][a-z]+(?:'s)?)\b/g, (match, before: string, space: string, word: string) => {
      if (/[.!?:;"“(]$/.test(before) || before === "") return match;
      const bare = word.replace(/'s$/, "").toLowerCase();
      if (COMMON.has(bare)) return match;
      return `${before}${space}${NAME}${word.endsWith("'s") ? "'s" : ""}`;
    });
  }
  return out;
}
