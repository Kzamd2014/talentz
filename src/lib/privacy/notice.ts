/**
 * The privacy notice every respondent sees, and the organization's own
 * additions to it (a contact and a link to its policy). Pure functions.
 */
import { fill } from "@/lib/i18n/fill";
import { en, type RespondentWords } from "@/lib/i18n/respondent/en";

export const PRIVACY_LIMITS = { contact: 200, policyUrl: 500 } as const;

export type PrivacySettings = { contact: string | null; policyUrl: string | null };

/** Check what an owner typed. The policy link must be a full https:// address. */
export function validatePrivacySettings(raw: { contact?: unknown; policyUrl?: unknown }) {
  const contact = (typeof raw.contact === "string" ? raw.contact : "").replace(/\s+/g, " ").trim();
  const policyUrl = (typeof raw.policyUrl === "string" ? raw.policyUrl : "").trim();
  const errors: Partial<Record<"contact" | "policyUrl", string>> = {};
  if (contact.length > PRIVACY_LIMITS.contact) errors.contact = `Keep the contact to ${PRIVACY_LIMITS.contact} characters.`;
  if (policyUrl) {
    let ok = policyUrl.length <= PRIVACY_LIMITS.policyUrl;
    try {
      ok = ok && new URL(policyUrl).protocol === "https:";
    } catch {
      ok = false;
    }
    if (!ok) errors.policyUrl = "Enter a full web address that starts with https://";
  }
  if (Object.keys(errors).length) return { ok: false as const, errors };
  return { ok: true as const, settings: { contact: contact || null, policyUrl: policyUrl || null } };
}

export type NoticeSection = { heading: string; paragraphs: string[] };

/**
 * The full survey notice, in plain words, in the reader's language.
 * `feedback` is a 360, whose comments only ever show as themes, never word
 * for word, as the page itself says, and are never sent to an AI.
 */
export function surveyNotice(orgName: string, settings: PrivacySettings, options: { ai?: boolean; languages?: boolean; feedback?: boolean } = {}, words: RespondentWords = en): NoticeSection[] {
  const org = { org: orgName };
  return [
    { heading: words.noticeCollectHeading, paragraphs: [words.noticeCollect, words.noticeProgress] },
    {
      heading: words.noticeWhoHeading,
      paragraphs: [fill(words.noticeWho, org), ...(options.feedback ? [] : [words.noticeComments]), ...(options.languages ? [words.noticeLanguage] : []), ...(options.ai && !options.feedback ? [fill(words.noticeAi, org)] : [])],
    },
    { heading: words.noticeEmailHeading, paragraphs: [words.noticeEmail] },
    {
      heading: words.noticeQuestionsHeading,
      paragraphs: [settings.contact ? fill(words.noticeContact, { contact: settings.contact }) : words.noticeNoContact],
    },
  ];
}

/**
 * The notice that opens each development plan page. Unlike surveys, a plan is
 * about the person by name; it says so, who can see it, and how long it is kept.
 */
const listWords = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

export function planNotice(
  orgName: string,
  settings: PrivacySettings,
  options: { planMonths: number; sharesPlacement?: boolean; fairnessFields?: string[] },
): NoticeSection[] {
  const sections: NoticeSection[] = [
    {
      heading: "This plan is about you, by name",
      paragraphs: [
        "Unlike a survey, this plan is not anonymous. It holds your name, your goals, the levels you and others give, your actions and any notes you add.",
        "Nothing in it comes from your survey answers, and it is never linked to them. Your survey answers stay anonymous.",
      ],
    },
    {
      heading: "Who can see it",
      paragraphs: [
        `You, and the people at ${orgName} who run development plans in Talentz.`,
        "Your manager sees it only if you turn on sharing on your plan page. It is off until you do, and you can turn it off at any time.",
      ],
    },
    ...(options.sharesPlacement
      ? [
          {
            heading: "Talent reviews",
            paragraphs: [
              `${orgName} also shows you where you were placed in its last finished talent review, on performance and growth potential. That placement is kept by the people team, not in this plan.`,
            ],
          },
        ]
      : []),
    ...(options.fairnessFields?.length
      ? [
          {
            heading: "Fairness checks",
            paragraphs: [
              `${orgName} may also record your ${listWords(options.fairnessFields.map((f) => f.toLowerCase()))} on its people list, only to check that talent decisions are fair across groups. These are not part of this plan. The people who run Talentz at ${orgName} can see them on your record, and you get them in a copy of your data. Your manager never sees them, and in any report they only appear as totals for groups of 5 or more people.`,
            ],
          },
        ]
      : []),
    {
      heading: "How long it is kept",
      paragraphs: [
        `The plan is deleted ${options.planMonths} ${options.planMonths === 1 ? "month" : "months"} after it is closed, or straight away if you are removed from ${orgName}'s people list. You can ask for a copy of what is held about you.`,
      ],
    },
    {
      heading: "Questions",
      paragraphs: [
        settings.contact
          ? `If you have questions about this plan or your data, contact ${settings.contact}.`
          : "If you have questions about this plan or your data, ask the person who sent you this link.",
      ],
    },
  ];
  return sections;
}
