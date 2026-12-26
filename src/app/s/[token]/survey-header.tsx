import { LockKeyhole } from "lucide-react";
import type { ReactNode } from "react";
import { PrivacyNotice } from "@/components/privacy-notice";
import { fill } from "@/lib/i18n/fill";
import { en, type RespondentWords } from "@/lib/i18n/respondent/en";
import { type PrivacySettings, surveyNotice } from "@/lib/privacy/notice";

/** The top of the survey, as respondents see it. Also used by the practitioner's preview. */
export function SurveyHeader({
  orgName,
  assessmentName,
  privacy,
  aiOn = false,
  feedbackFor,
  words = en,
  severalLanguages = false,
  children,
}: {
  /** Talentz's own words in the reader's language. */
  words?: RespondentWords;
  /** Offered in more than one language, so the rule for comments by language applies. */
  severalLanguages?: boolean;
  /** A 360: the first name of the person the feedback is about. */
  feedbackFor?: string;
  orgName: string;
  assessmentName: string;
  privacy: PrivacySettings;
  aiOn?: boolean;
  children?: ReactNode;
}) {
  const names = { org: orgName, name: feedbackFor ?? "" };
  return (
    <header className="mb-8 space-y-3">
      <p className="text-sm text-muted-foreground">
        {fill(feedbackFor ? words.feedbackWouldLike : words.wouldLikeViews, names)}
      </p>
      <h1 className="text-3xl font-semibold sm:text-4xl">{feedbackFor ? fill(words.feedbackTitle, names) : <bdi>{assessmentName}</bdi>}</h1>
      <p>{feedbackFor ? fill(words.feedbackInstructions, names) : words.instructions}</p>
      <p className="flex gap-3 rounded-xl bg-secondary px-4 py-3.5 text-sm leading-relaxed" data-testid="anonymity-promise">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        <span>{feedbackFor ? fill(words.feedbackPromise, names) : words.promise}</span>
      </p>
      <PrivacyNotice sections={surveyNotice(orgName, privacy, { ai: aiOn, languages: severalLanguages, feedback: Boolean(feedbackFor) }, words)} policyUrl={privacy.policyUrl} words={words} />
      {children}
    </header>
  );
}
