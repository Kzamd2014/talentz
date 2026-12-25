/** Talentz's own words on respondent pages and emails, by language. */
import type { LanguageCode } from "../languages";
import { ar } from "./ar";
import { de } from "./de";
import { en, type RespondentWords } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { ptBR } from "./pt-BR";
import { zhHans } from "./zh-Hans";

export type { RespondentWords } from "./en";

/**
 * For right-to-left languages: keep names, titles and addresses (often in
 * Latin letters) from pulling the punctuation around them to the wrong side.
 * U+2068 and U+2069 are invisible and mean "treat this part on its own".
 */
const isolated = (words: RespondentWords): RespondentWords =>
  Object.fromEntries(Object.entries(words).map(([k, v]) => [k, v.replace(/\{(?:org|title|contact|address|name)\}/g, "\u2068$&\u2069")])) as RespondentWords;

export const RESPONDENT_WORDS: Record<LanguageCode, RespondentWords> = {
  en,
  es,
  fr,
  de,
  "pt-BR": ptBR,
  "zh-Hans": zhHans,
  ar: isolated(ar),
};

/** The words for one survey. One that stays open, or repeats with the same people, handles addresses differently, and says so. */
export function wordsFor(language: LanguageCode, { ongoing = false, repeats = false }: { ongoing?: boolean; repeats?: boolean }): RespondentWords {
  const words = RESPONDENT_WORDS[language];
  if (ongoing) return { ...words, promise: words.ongoingPromise, noticeCollect: words.ongoingCollect, noticeWho: words.ongoingWho, noticeEmail: words.ongoingEmail };
  return repeats ? { ...words, noticeEmail: `${words.noticeEmail} ${words.repeatingEmail}` } : words;
}
