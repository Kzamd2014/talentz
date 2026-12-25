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
  children,
}: {
  /** Talentz's own words in the reader's language. 360s are in English for now. */
  words?: RespondentWords;
  /** A 360: the first name of the person the feedback is about. */
  feedbackFor?: string;
  orgName: string;
  assessmentName: string;
  privacy: PrivacySettings;
  aiOn?: boolean;
  children?: ReactNode;
}) {
  return (
    <header className="mb-8 space-y-3">
      <p className="text-sm text-muted-foreground">
        {feedbackFor ? `${orgName} would like your feedback on how ${feedbackFor} works.` : fill(words.wouldLikeViews, { org: orgName })}
      </p>
      <h1 className="text-3xl font-semibold sm:text-4xl">{feedbackFor ? `Feedback for ${feedbackFor}` : assessmentName}</h1>
      <p>
        {feedbackFor
          ? `For each statement, choose how much you agree, from what you have seen of ${feedbackFor}'s work. Choose "Don't know" if you haven't seen it.`
          : words.instructions}
      </p>
      <p className="flex gap-3 rounded-xl bg-secondary px-4 py-3.5 text-sm leading-relaxed" data-testid="anonymity-promise">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
        {feedbackFor ? (
          <span>
            Your answers are combined with at least 4 other people&apos;s and never shown on their own. {feedbackFor} sees
            each group&apos;s results only where 5 or more people in it answered, and comments only as themes, never word
            for word. Nobody can see which answers are yours.
          </span>
        ) : (
          <span>{words.promise}</span>
        )}
      </p>
      <PrivacyNotice sections={surveyNotice(orgName, privacy, { ai: aiOn }, words)} policyUrl={privacy.policyUrl} words={words} />
      {children}
    </header>
  );
}
