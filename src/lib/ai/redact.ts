/**
 * Remove names and contact details from comments before they are sent to an
 * AI provider. This is deliberately cautious: it would rather hide a product
 * name than send a person's name.
 *
 * - Email addresses, web links, phone numbers and @mentions are replaced.
 * - Names taken from the assessment's invite emails (jane.doe@... gives
 *   "jane" and "doe") are replaced wherever they appear, in any case, with or
 *   without accents.
 * - Names on the organization's lists are replaced where they are written as
 *   names, so "will" and "mark" stay in a sentence. This is the only way to
 *   spot a name in a script without capitals (Arabic, Chinese).
 * - Any other capitalized word that doesn't start a sentence, in any alphabet,
 *   is treated as a possible name and replaced, unless it is a common word
 *   (days, months, "I", "OK"...). Words in all capitals (HR, IT) are kept.
 */
import { hideNames, isNameWord, nameWords, plainText, readNames } from "./names";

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
    const local = email.normalize("NFC").split("@")[0]?.toLowerCase() ?? "";
    for (const part of local.split(/[^\p{L}\p{M}]+/u)) {
      if (part.length >= 3) names.add(part);
    }
  }
  return [...names];
}

const WORD = /[\p{L}\p{M}]+(?:[-‐‑‒–'’‘ʼ][\p{L}\p{M}]+)*/gu;
const POSSESSIVE = /['’]s$/;
/** What may stand between the end of a sentence and the first word of the next. */
const OPENING = /[\s"“”„«»'‘’([¿¡]/;
const SENTENCE_END = /[.!?:;…。؟؛]/;

/** Invisible characters inside a run of letters: they can hide a name, or stand where a space should be. */
const JOINED = /[\p{L}\p{M}]+(?:[\p{Cf}\p{Default_Ignorable_Code_Point}]+[\p{L}\p{M}]+)+/gu;
const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]+/u;
const MARKERS = new Set(["email", "link", "phone", "name"]);

/** Whether the word at `at` starts a sentence, where a capital says nothing. */
function startsSentence(text: string, at: number): boolean {
  let i = at - 1;
  while (i >= 0 && OPENING.test(text[i])) i--;
  // A pause ("my boss... Sarah") isn't the end of a sentence.
  return i < 0 || (SENTENCE_END.test(text[i]) && !(text[i] === "." && text[i - 1] === "."));
}

/**
 * Makes a function that takes names and contact details out of a text. Build
 * it once for many texts: with thousands of names, getting them ready is the
 * slow part. `known` names go in any case, `listed` ones as names are written.
 */
export function redactor(known: string[] = [], listed: string[] = []): (text: string) => string {
  const anyCase = nameWords(known, true);
  const asWritten = readNames([...known, ...listed]);
  return (input) => {
    const parted = input
      .replace(/[™℠©®]/g, " $&")
      .replace(JOINED, (run) => {
        const parts = run.split(INVISIBLE);
        return parts.some((w) => isNameWord(w, anyCase)) ? parts.join(" ") : run;
      });
    const contacts = plainText(parted)
      .replace(/[\p{L}\p{M}\p{N}_.+-]+@[\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{M}\p{N}_-]+)+/gu, "[email]")
      .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "[link]")
      .replace(/(?<![\w])\+?\p{Nd}[\p{Nd}\s().-]{6,}\p{Nd}/gu, "[phone]")
      .replace(/(^|\s)@[\p{L}\p{M}\p{N}_]+/gu, `$1${NAME}`);
    return hideNames(contacts, asWritten)
      .text.replace(/PERSON_\d+/g, NAME)
      .replace(WORD, (word, at: number, text: string) => {
        // Our own [email], [link], [phone] and [name].
        if (MARKERS.has(word) && text[at - 1] === "[" && text[at + word.length] === "]") return word;
        const bare = word.replace(POSSESSIVE, "");
        const capitalized = /(?<![\p{L}\p{M}])\p{Lu}\p{M}*\p{Ll}/u.test(bare) && !COMMON.has(word.toLowerCase().replace(/’/g, "'")) && !COMMON.has(bare.toLowerCase());
        if (!isNameWord(word, anyCase) && !(capitalized && !startsSentence(text, at))) return word;
        return NAME + word.slice(bare.length);
      });
  };
}

/** One text. For many, make a redactor once. */
export const redact = (text: string, knownNames: string[] = []): string => redactor(knownNames)(text);
