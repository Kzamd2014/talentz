/**
 * What Talentz says in a Slack or Teams channel (Release 5). Pure: no
 * database, no network. The rules:
 * - Never a link, an access code, a person's name or email, or any figure.
 *   A channel is read by many people, and a link or code there would let
 *   anyone answer as someone else. People use the link in their email or the
 *   code on their card.
 * - The survey's name is the practitioner's own label, so anything in it
 *   that looks like a link, an email address or a code is taken out.
 * - Plain words, as on the survey pages.
 */
import { CODE_ALPHABET } from "@/lib/invites/code";

export type TeamMessageKind = "opening" | "reminder" | "closing-soon";
export type NoticeKind = "closed" | "check-ins";

// Any web address: with a scheme, starting www., or a host name with a letters-only ending (acme.ai/s, talentz.example).
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?/gi;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const ALPHA = CODE_ALPHABET.replace(/[^A-Z0-9]/g, "");
// A code typed with or without its dash, in any case: 5+5 or 10 characters from the code alphabet.
const CODE = new RegExp(`\\b[${ALPHA}]{5}[\\s-]?[${ALPHA}]{5}\\b`, "gi");
// The dashed form first, so a word before a code ("Pulse ABCDE-FGHJK") can't pair up with half of it.
const DASHED = new RegExp(`\\b[${ALPHA}]{5}-[${ALPHA}]{5}\\b`, "gi");
const TOKEN = /[A-Za-z0-9_-]{20,}/g;
const PRINTED = new RegExp(`^[${ALPHA}]{5}-[${ALPHA}]{5}$`);
/** A code as printed (upper case with its dash), or any code-shaped run with a digit in it. Plain words like "Engagement" stay. */
const codeLike = (m: string) => /\d/.test(m) || PRINTED.test(m);

/** A survey or organization name, safe to put in a channel. */
export function safeName(name: string): string {
  const cleaned = name
    .replace(EMAIL, "")
    .replace(LINK, "")
    .replace(TOKEN, "")
    .replace(DASHED, (m) => (codeLike(m) ? "" : m))
    .replace(CODE, (m) => (codeLike(m) ? "" : m))
    .replace(/[<>*_~`|[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || "a survey";
}

/** A date as people read it, in the organization's time zone. */
function day(closeAt: Date, timeZone: string): string {
  try {
    return closeAt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone });
  } catch {
    return closeAt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  }
}

export type TeamMessageInput = { orgName: string; surveyName: string; closeAt: Date | null; timeZone?: string };

const HOW = "Use the private link in your email, or the code on your card. Your answers are anonymous: results only show when at least 5 people have answered.";

/** A message for the team channel. */
export function teamMessage(kind: TeamMessageKind, input: TeamMessageInput): string {
  const survey = safeName(input.surveyName);
  const org = safeName(input.orgName);
  const until = input.closeAt ? ` It's open until ${day(input.closeAt, input.timeZone ?? "UTC")}.` : "";
  if (kind === "opening") return `${org} would like your views: "${survey}" is now open.${until} ${HOW}`;
  if (kind === "reminder") return `A reminder: "${survey}" is still open, and every view counts.${until} ${HOW}`;
  return `"${survey}" closes soon.${until} If you haven't answered yet, there's still time. ${HOW}`;
}

/** A notice for practitioners' own channel. No figures: what to look at is in Talentz. */
export function practitionerNotice(kind: "closed", input: { surveyName: string; resultsReady: boolean }): string;
export function practitionerNotice(kind: "check-ins", input?: Record<string, never>): string;
export function practitionerNotice(kind: NoticeKind, input: { surveyName?: string; resultsReady?: boolean } = {}): string {
  if (kind === "closed") {
    const survey = safeName(input.surveyName ?? "");
    return input.resultsReady
      ? `"${survey}" has closed and its results are ready in Talentz.`
      : `"${survey}" has closed. It had too few responses for results.`;
  }
  // No count: in a small organization "1 check-in" could point to one person's plan.
  return "Development plan check-ins are due in the next week. See Plans in Talentz.";
}

/**
 * A last check before anything is posted: no link, email address, access
 * code or long token. Throws, so a bug can never post one.
 */
export function assertSafeForChannel(text: string): string {
  const found = [LINK, EMAIL, TOKEN].some((re) => new RegExp(re.source, re.flags).test(text)) ||
    [DASHED, CODE].some((re) => [...text.matchAll(new RegExp(re.source, re.flags))].some((m) => codeLike(m[0])));
  if (found) throw new Error("A channel message can't contain a link, an email address or a code.");
  return text;
}
