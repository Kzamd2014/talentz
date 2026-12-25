"use client";

import { useEffect } from "react";
import { SurveyClosing } from "@/components/calendar/survey-closing";
import { TranslationNote } from "@/components/translation-note";
import type { SurveySection } from "@/lib/data/survey";
import { type LanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import type { RespondentWords } from "@/lib/i18n/respondent";
import type { PrivacySettings } from "@/lib/privacy/notice";
import type { Answers } from "@/lib/survey/answers";
import { SurveyForm } from "./survey-form";
import { SurveyHeader } from "./survey-header";

/** The survey in one language: its questions, and Talentz's own words around them. */
export type SurveyVersion = { language: LanguageCode; title: string; sections: SurveySection[]; words: RespondentWords };

/** The whole survey as respondents see it, in its language and reading direction. Also the practitioner's preview. */
export function SurveyView({
  token,
  version,
  orgName,
  privacy,
  aiOn,
  feedbackFor,
  closeAt,
  initial,
  noSaving = false,
  preview = false,
}: {
  token: string;
  version: SurveyVersion;
  orgName: string;
  privacy: PrivacySettings;
  aiOn?: boolean;
  /** A 360: the first name of the person the feedback is about. */
  feedbackFor?: string;
  /** ISO time, when there is a close date. */
  closeAt?: string;
  initial: Answers;
  noSaving?: boolean;
  preview?: boolean;
}) {
  const { language, title, sections, words } = version;

  // Screen readers and browser translation go by the page's own language, not only this part's.
  useEffect(() => {
    if (preview) return;
    const before = document.documentElement.lang;
    document.documentElement.lang = language;
    return () => {
      document.documentElement.lang = before;
    };
  }, [language, preview]);

  return (
    <div lang={language} dir={LANGUAGES[language].dir} data-testid="survey-view">
      <TranslationNote language={language} words={words} className="mb-6" />
      <SurveyHeader orgName={orgName} assessmentName={title} privacy={privacy} aiOn={aiOn} feedbackFor={feedbackFor} words={words}>
        {closeAt ? <SurveyClosing closeAt={closeAt} language={language} words={words} /> : null}
        {Object.keys(initial).length > 0 ? (
          <p className="rounded-lg border border-brass/40 bg-card px-4 py-2.5 text-sm" data-testid="welcome-back">
            {words.welcomeBack}
          </p>
        ) : null}
      </SurveyHeader>
      <SurveyForm token={token} sections={sections} initial={initial} noSaving={noSaving} preview={preview} words={words} />
    </div>
  );
}
