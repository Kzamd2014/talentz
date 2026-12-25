/**
 * The languages people can answer surveys in. The dashboard stays in English.
 * Pure data and functions, shared by the server and the browser.
 */
export const LANGUAGE_CODES = ["en", "es", "fr", "de", "pt-BR", "zh-Hans", "ar"] as const;
export type LanguageCode = (typeof LANGUAGE_CODES)[number];

export type Language = {
  /** What the dashboard calls it. */
  english: string;
  /** What its readers call it, for the language picker. */
  own: string;
  dir: "ltr" | "rtl";
  /**
   * Whether a fluent speaker has checked Talentz's own words in this language
   * (src/lib/i18n/respondent/). Until then the survey says they were
   * translated by a computer. English is the original.
   */
  reviewed: boolean;
};

export const LANGUAGES: Record<LanguageCode, Language> = {
  en: { english: "English", own: "English", dir: "ltr", reviewed: true },
  es: { english: "Spanish", own: "Español", dir: "ltr", reviewed: false },
  fr: { english: "French", own: "Français", dir: "ltr", reviewed: false },
  de: { english: "German", own: "Deutsch", dir: "ltr", reviewed: false },
  "pt-BR": { english: "Portuguese (Brazil)", own: "Português (Brasil)", dir: "ltr", reviewed: false },
  "zh-Hans": { english: "Chinese (Simplified)", own: "简体中文", dir: "ltr", reviewed: false },
  ar: { english: "Arabic", own: "العربية", dir: "rtl", reviewed: false },
};

export const DEFAULT_LANGUAGE: LanguageCode = "en";

export const isLanguageCode = (v: unknown): v is LanguageCode => (LANGUAGE_CODES as readonly unknown[]).includes(v);

/** A stored or typed code, or English when it isn't one Talentz knows. */
export const toLanguage = (v: unknown): LanguageCode => (isLanguageCode(v) ? v : DEFAULT_LANGUAGE);

/** Traditional Chinese readers get their next choice, not Simplified. */
const TRADITIONAL = /^zh-(hant|tw|hk|mo)\b/;

/**
 * The best match between what a browser asks for ("Accept-Language") and the
 * languages on offer, or null when none fits. "es-MX" matches "es", and any
 * Portuguese matches "pt-BR". The header is only read, never stored.
 */
export function matchLanguage(acceptLanguage: string | null | undefined, offered: readonly LanguageCode[]): LanguageCode | null {
  const wanted = (acceptLanguage ?? "")
    .slice(0, 500)
    .split(",")
    .map((part, n) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim().match(/^q=([\d.]+)$/)?.[1]).find(Boolean);
      return { tag: tag.toLowerCase(), q: q === undefined ? 1 : Number(q), n };
    })
    .filter((w) => w.tag && w.tag !== "*" && w.q > 0)
    .sort((a, b) => b.q - a.q || a.n - b.n);
  for (const { tag } of wanted) {
    if (TRADITIONAL.test(tag)) continue;
    const base = tag.split("-")[0];
    const match =
      offered.find((code) => code.toLowerCase() === tag) ?? offered.find((code) => code.toLowerCase().split("-")[0] === base);
    if (match) return match;
  }
  return null;
}
