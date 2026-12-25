/**
 * The printable code cards (Release 5 task 3): each code with a QR code that
 * opens the survey straight away. QR codes are made here on the server with
 * the MIT-licensed `qrcode` package; nothing is sent to an outside service.
 */
import QRCode from "qrcode";
import { type LanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { codeEntryUrl, codeSurveyUrl } from "./code";

export type CodeCard = { code: string; group: string | null; qr: string };
export type CodeSheet = { surveyName: string; entry: string; language: LanguageCode; /** What readers call each language on offer, when there are several. */ languages: string[]; cards: CodeCard[] };

/** The web address people type their code at, without https://, for printing. */
export const shortEntryAddress = () => codeEntryUrl().replace(/^https?:\/\//, "");

/** A QR code as an SVG, black on white, for a code's survey address. */
export async function qrSvg(code: string): Promise<string> {
  return QRCode.toString(codeSurveyUrl(code), { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
}

export async function codeSheet(
  survey: { name: string; languages: LanguageCode[] },
  codes: { code: string; group: string | null }[],
): Promise<CodeSheet> {
  const cards = await Promise.all(codes.map(async (c) => ({ ...c, qr: await qrSvg(c.code) })));
  const [language, ...others] = survey.languages;
  return {
    surveyName: survey.name,
    entry: shortEntryAddress(),
    language,
    languages: others.length ? survey.languages.map((l) => LANGUAGES[l].own) : [],
    cards,
  };
}
