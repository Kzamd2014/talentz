/**
 * The printable code cards (Release 5 task 3): each code with a QR code that
 * opens the survey straight away. QR codes are made here on the server with
 * the MIT-licensed `qrcode` package; nothing is sent to an outside service.
 */
import QRCode from "qrcode";
import { codeEntryUrl, codeSurveyUrl } from "./code";

export type CodeCard = { code: string; group: string | null; qr: string };
export type CodeSheet = { surveyName: string; entry: string; cards: CodeCard[] };

/** The web address people type their code at, without https://, for printing. */
export const shortEntryAddress = () => codeEntryUrl().replace(/^https?:\/\//, "");

/** A QR code as an SVG, black on white, for a code's survey address. */
export async function qrSvg(code: string): Promise<string> {
  return QRCode.toString(codeSurveyUrl(code), { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
}

export async function codeSheet(surveyName: string, codes: { code: string; group: string | null }[]): Promise<CodeSheet> {
  const cards = await Promise.all(codes.map(async (c) => ({ ...c, qr: await qrSvg(c.code) })));
  return { surveyName, entry: shortEntryAddress(), cards };
}
