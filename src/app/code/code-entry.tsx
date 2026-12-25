"use client";

import { useState } from "react";
import { CenteredCard } from "@/components/centered-card";
import { LanguagePicker } from "@/components/language-picker";
import { PageLanguage } from "@/components/page-language";
import { TranslationNote } from "@/components/translation-note";
import { LANGUAGE_CODES, type LanguageCode, LANGUAGES } from "@/lib/i18n/languages";
import { RESPONDENT_WORDS } from "@/lib/i18n/respondent";
import { CodeForm } from "./code-form";

const OPTIONS = LANGUAGE_CODES.map((language) => ({ language }));

export function CodeEntry({ startIn }: { startIn: LanguageCode }) {
  const [language, setLanguage] = useState(startIn);
  const words = RESPONDENT_WORDS[language];
  return (
    <div lang={language} dir={LANGUAGES[language].dir} className="flex flex-1 flex-col">
      <PageLanguage language={language} title={words.codeTitle} />
      <CenteredCard title={words.codeTitle} description={words.codeIntro}>
        <LanguagePicker id="code-language" language={language} options={OPTIONS} words={words} onPick={setLanguage} />
        <CodeForm words={words} language={language} />
        <div className="space-y-2 text-sm text-muted-foreground" data-testid="code-help">
          <p>{words.codeRandom}</p>
          <p>{words.codeOnce}</p>
          <p>{words.codeLost}</p>
        </div>
        <TranslationNote language={language} words={words} />
      </CenteredCard>
    </div>
  );
}
