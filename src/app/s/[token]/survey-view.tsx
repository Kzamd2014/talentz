"use client";

import { useEffect, useState } from "react";
import { LanguagePicker } from "@/components/language-picker";
import { SurveyClosing } from "@/components/calendar/survey-closing";
import { PageLanguage } from "@/components/page-language";
import { TranslationNote } from "@/components/translation-note";
import type { SurveySection } from "@/lib/data/survey";
import { isLanguageCode, type LanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import type { RespondentWords } from "@/lib/i18n/respondent";
import type { PrivacySettings } from "@/lib/privacy/notice";
import type { Answers } from "@/lib/survey/answers";
import { SurveyForm } from "./survey-form";
import { SurveyHeader } from "./survey-header";

/** The survey in one language: its questions, and Talentz's own words around them. */
export type SurveyVersion = {
  language: LanguageCode;
  title: string;
  sections: SurveySection[];
  words: RespondentWords;
  /** False for a translation nobody has reviewed yet. Only the practitioner's preview shows those. */
  reviewed?: boolean;
};

/**
 * The whole survey as respondents see it, in its language and reading
 * direction. Also the practitioner's preview. With several languages, people
 * switch on the page itself: answers stay, and the choice never reaches the
 * server (comments are sorted by their own words, src/lib/i18n/detect.ts).
 */
export function SurveyView({
  token,
  versions,
  startIn,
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
  /** Every language on offer, the survey's main one first. */
  versions: SurveyVersion[];
  startIn: LanguageCode;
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
  const [picked, setPicked] = useState<LanguageCode>(startIn);
  const offered = versions.map((v) => v.language);
  // The links in an email in several languages end in "#lang=es" and the like.
  useEffect(() => {
    const asked = new URLSearchParams(window.location.hash.slice(1)).get("lang");
    // The address is only known in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isLanguageCode(asked) && offered.includes(asked)) setPicked(asked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const several = versions.length > 1;
  const { language, title, sections, words } = versions.find((v) => v.language === picked) ?? versions[0];

  return (
    <div lang={language} dir={LANGUAGES[language].dir} data-testid="survey-view">
      {preview ? null : <PageLanguage language={language} title={words.pageTitle} />}
      {several ? (
        <LanguagePicker
          id="survey-language"
          className="mb-6"
          language={language}
          options={versions.map((v) => ({ language: v.language, note: v.reviewed === false ? " (not reviewed yet)" : undefined }))}
          words={words}
          onPick={setPicked}
        />
      ) : null}
      <TranslationNote language={language} words={words} className="mb-6" />
      <SurveyHeader orgName={orgName} assessmentName={title} privacy={privacy} aiOn={aiOn} feedbackFor={feedbackFor} words={words} severalLanguages={several && !feedbackFor}>
        {closeAt ? <SurveyClosing closeAt={closeAt} language={language} words={words} /> : null}
        {Object.keys(initial).length > 0 ? (
          <p className="rounded-lg border border-brass/40 bg-card px-4 py-2.5 text-sm" data-testid="welcome-back">
            {words.welcomeBack}
          </p>
        ) : null}
      </SurveyHeader>
      <SurveyForm token={token} sections={sections} initial={initial} noSaving={noSaving} preview={preview} words={words} severalLanguages={several && !feedbackFor} />
    </div>
  );
}
