"use client";

import { Languages } from "lucide-react";
import { selectClass } from "@/components/form-field";
import { useMounted } from "@/components/report/use-mounted";
import { type LanguageCode, LANGUAGES, toLanguage } from "@/lib/i18n/languages";
import type { RespondentWords } from "@/lib/i18n/respondent";
import { cn } from "@/lib/utils";

/** Lets someone answering switch language. The choice stays in the browser. */
export function LanguagePicker({
  id,
  language,
  options,
  words,
  onPick,
  className,
}: {
  id: string;
  language: LanguageCode;
  options: { language: LanguageCode; /** Added after the name, in the preview. */ note?: string }[];
  words: RespondentWords;
  onPick: (language: LanguageCode) => void;
  className?: string;
}) {
  const mounted = useMounted();
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium">
        <Languages aria-hidden="true" className="size-4 text-primary" />
        {words.language}
        {language === "en" ? null : (
          <span lang="en" dir="ltr">
            (Language)
          </span>
        )}
      </label>
      <select
        id={id}
        value={language}
        // Until the page is ready, a choice would be lost.
        disabled={!mounted}
        onChange={(e) => onPick(toLanguage(e.target.value))}
        className={cn(selectClass, "h-11 w-auto max-w-full bg-card")}
      >
        {options.map((o) => (
          <option key={o.language} value={o.language} lang={o.language}>
            {LANGUAGES[o.language].own}
            {o.note ?? ""}
          </option>
        ))}
      </select>
    </div>
  );
}
